/**
 * Reads Kindle (MOBI) dictionaries: the headword index, inflection rules, and PalmDOC or HUFF/CDIC
 * text. DRM-protected books are refused: nothing here removes protection. The layout follows what
 * KindleUnpack documents.
 */
import { readFileSync, statSync } from 'node:fs'
import { sanitizeHtml } from '@engclaw/dictionary'
import { ImportError, type ImportSource, type Limits, type StagedFile } from './common'
import { huffCdic, palmDoc } from './mobi-compression'

const NONE = 0xffffffff
const MAX_FILE = 1024 ** 3
const MAX_TEXT = 1024 ** 3
const MAX_RECORD_TEXT = 64 * 1024
/** Names some conversion tools put into the inflection index; they are not words. */
const NOT_WORDS = new Set(['glossary', 'no-table-tags'])

const invalid = (message = 'the Kindle file is damaged') => new ImportError('invalid', message)

type TagRow = [tag: number, perEntry: number, mask: number, end: number]
interface IndexEntry {
  key: Buffer
  tags(): Map<number, number[]>
}

function variable(data: Buffer, at: number): [used: number, value: number] {
  let value = 0
  for (let used = 1; used <= 5; used++) {
    const byte = data.readUInt8(at + used - 1)
    value = value * 128 + (byte & 0x7f)
    if (byte & 0x80) return [used, value]
  }
  throw invalid()
}

function readTags(table: TagRow[], controlBytes: number, data: Buffer, start: number) {
  const found: { tag: number; perEntry: number; count?: number; bytes?: number }[] = []
  let control = 0
  let at = start + controlBytes
  for (const [tag, perEntry, mask, end] of table) {
    if (end === 1) {
      control++
      continue
    }
    let value = data.readUInt8(start + control) & mask
    if (!value) continue
    if (value === mask && (mask & (mask - 1)) !== 0) {
      const [used, bytes] = variable(data, at)
      at += used
      found.push({ tag, perEntry, bytes })
    } else {
      let shift = mask
      while (!(shift & 1)) {
        shift >>= 1
        value >>= 1
      }
      found.push({ tag, perEntry, count: value })
    }
  }
  const tags = new Map<number, number[]>()
  for (const { tag, perEntry, count, bytes } of found) {
    const values: number[] = []
    const next = () => {
      const [used, value] = variable(data, at)
      at += used
      values.push(value)
      return used
    }
    if (count !== undefined) for (let i = 0; i < count * perEntry; i++) next()
    else for (let used = 0; used < bytes!;) used += next()
    tags.set(tag, values)
  }
  return tags
}

/** One of the book's indexes: a describing record followed by the records that hold entries. */
function readIndex(record: (i: number) => Buffer, first: number, limit: number): IndexEntry[] {
  const main = record(first)
  if (main.toString('latin1', 0, 4) !== 'INDX') throw invalid('the dictionary index is missing')
  const headerLength = main.readUInt32BE(4)
  const records = main.readUInt32BE(24)
  const wideKeys = main.length >= 184 && main.readUInt32BE(164) === 0
  const ordtCount = main.length >= 184 ? main.readUInt32BE(168) : 0
  const ordtAt = main.length >= 184 ? main.readUInt32BE(176) : 0
  const ordt =
    ordtCount && ordtCount < 65_536 && main.toString('latin1', ordtAt, ordtAt + 4) === 'ORDT'
      ? Array.from({ length: ordtCount }, (_, i) => main.readUInt16BE(ordtAt + 4 + 2 * i))
      : undefined
  if (main.toString('latin1', headerLength, headerLength + 4) !== 'TAGX')
    throw invalid('the dictionary index is not readable')
  const tagLength = main.readUInt32BE(headerLength + 4)
  const controlBytes = main.readUInt32BE(headerLength + 8)
  const table: TagRow[] = []
  for (let o = headerLength + 12; o + 4 <= headerLength + tagLength; o += 4)
    table.push([main[o]!, main[o + 1]!, main[o + 2]!, main[o + 3]!])
  /** Some books spell index keys as positions in a character table of their own. */
  const spelled = (key: Buffer): Buffer => {
    if (!ordt) return key
    const step = wideKeys ? 2 : 1
    let text = ''
    for (let i = 0; i + step <= key.length; i += step) {
      const code = step === 2 ? key.readUInt16BE(i) : key[i]!
      text += String.fromCharCode(ordt[code] ?? code)
    }
    return Buffer.from(text, 'utf8')
  }
  const entries: IndexEntry[] = []
  for (let r = 1; r <= records; r++) {
    const data = record(first + r)
    if (data.toString('latin1', 0, 4) !== 'INDX') throw invalid()
    const offsets = data.readUInt32BE(20)
    const count = data.readUInt32BE(24)
    if (entries.length + count > limit) throw new ImportError('too-large', 'too many entries')
    for (let i = 0; i < count; i++) {
      const at = data.readUInt16BE(offsets + 4 + 2 * i)
      const length = data.readUInt8(at)
      entries.push({
        key: spelled(data.subarray(at + 1, at + 1 + length)),
        tags: () => readTags(table, controlBytes, data, at + 1 + length),
      })
    }
  }
  return entries
}

/**
 * Applies one inflection rule to a headword. Low bytes move the editing position or choose between
 * inserting and deleting at either end; the rest are the letters inserted or deleted.
 */
export function applyInflection(word: Buffer, rule: Buffer): Buffer | null {
  const letters = [...word]
  let mode = 0
  let at = letters.length
  for (const code of rule) {
    if (code >= 0x0a && code <= 0x13) {
      if (mode !== 2 && mode !== 3) {
        mode = 2
        at = letters.length
      }
      at -= code - 0x0a
    } else if (code > 0x13) {
      if (!mode || at < 0 || at > letters.length) return null
      if (mode === 1) letters.splice(at++, 0, code)
      else if (mode === 2) letters.splice(at, 0, code)
      else if (mode === 3) {
        if (at < 1 || letters.splice(--at, 1)[0] !== code) return null
      } else if (letters.splice(at, 1)[0] !== code) return null
    } else if (code >= 1 && code <= 4) {
      const front = code === 1 || code === 4
      const same = front ? mode === 1 || mode === 4 : mode === 2 || mode === 3
      if (!same) at = front ? 0 : letters.length
      mode = code
    } else return null
  }
  return Buffer.from(letters)
}

/** Removes the bookkeeping appended to each text record. */
function trimRecord(data: Buffer, flags: number): Buffer {
  let end = data.length
  for (let rest = flags >> 1; rest; rest >>= 1) {
    if (!(rest & 1)) continue
    let size = 0
    let at = end - 1
    for (let shift = 0; shift < 28 && at >= 0; shift += 7) {
      const byte = data[at--]!
      size |= (byte & 0x7f) << shift
      if (byte & 0x80) break
    }
    end -= size
    if (end < 0) throw invalid()
  }
  if (flags & 1 && end > 0) end -= (data[end - 1]! & 3) + 1
  return data.subarray(0, Math.max(0, end))
}

function exthRecords(header: Buffer): Map<number, Buffer> {
  const records = new Map<number, Buffer>()
  if (header.length < 132 || !(header.readUInt32BE(128) & 0x40)) return records
  const start = 16 + header.readUInt32BE(20)
  if (header.toString('latin1', start, start + 4) !== 'EXTH') return records
  let at = start + 12
  for (let i = 0; i < header.readUInt32BE(start + 8) && at + 8 <= header.length; i++) {
    const length = header.readUInt32BE(at + 4)
    if (length < 8) break
    records.set(header.readUInt32BE(at), header.subarray(at + 8, at + length))
    at += length
  }
  return records
}

const imageType = (data: Buffer): string | null =>
  data[0] === 0xff && data[1] === 0xd8
    ? 'jpg'
    : data.toString('latin1', 1, 4) === 'PNG'
      ? 'png'
      : data.toString('latin1', 0, 3) === 'GIF'
        ? 'gif'
        : null

function parse(path: string, limits: Limits) {
  if (statSync(path).size > MAX_FILE) throw new ImportError('too-large', 'the file is too large')
  const file = readFileSync(path)
  if (file.length < 80 || file.toString('latin1', 60, 68) !== 'BOOKMOBI')
    throw new ImportError('unsupported', 'this is not a MOBI file')
  const count = file.readUInt16BE(76)
  const offsets = Array.from({ length: count }, (_, i) => file.readUInt32BE(78 + 8 * i))
  const record = (i: number): Buffer => {
    const from = offsets[i]
    const to = offsets[i + 1] ?? file.length
    if (from === undefined || from > to || to > file.length) throw invalid()
    return file.subarray(from, to)
  }
  const header = record(0)
  if (header.toString('latin1', 16, 20) !== 'MOBI') throw invalid()
  if (header.readUInt16BE(12) !== 0)
    throw new ImportError('protected', 'this Kindle book is protected by DRM')
  const orth = header.readUInt32BE(40)
  if (orth === NONE) throw new ImportError('not-dictionary', 'this Kindle book is not a dictionary')
  const compression = header.readUInt16BE(0)
  const textRecords = header.readUInt16BE(8)
  const headerLength = header.readUInt32BE(20)
  const flags = headerLength >= 228 ? header.readUInt16BE(242) : 0
  const decoder = new TextDecoder(header.readUInt32BE(28) === 1252 ? 'windows-1252' : 'utf-8')

  let expand: (data: Buffer) => Buffer
  if (compression === 1) expand = (data) => data
  else if (compression === 2) expand = (data) => palmDoc(data, MAX_RECORD_TEXT)
  else if (compression === 17480) {
    const first = header.readUInt32BE(112)
    const total = header.readUInt32BE(116)
    if (total < 2 || first + total > count) throw invalid()
    const cdics = Array.from({ length: total - 1 }, (_, i) => record(first + 1 + i))
    expand = huffCdic(record(first), cdics, MAX_RECORD_TEXT)
  } else throw new ImportError('unsupported', 'unsupported text compression')

  const parts: Buffer[] = []
  let length = 0
  for (let i = 1; i <= textRecords; i++) {
    const part = expand(trimRecord(record(i), flags))
    length += part.length
    if (length > MAX_TEXT) throw new ImportError('too-large', 'the text is too large')
    parts.push(part)
  }
  const text = Buffer.concat(parts, length)

  const entries = readIndex(record, orth, limits.entries).map((e) => {
    const tags = e.tags()
    return {
      key: e.key,
      word: decoder.decode(e.key),
      start: tags.get(1)?.[0],
      length: tags.get(2)?.[0],
      inflections: tags.get(42) ?? [],
    }
  })
  const inflectionAt = header.readUInt32BE(44)
  let rules: IndexEntry[] = []
  if (inflectionAt !== NONE) {
    try {
      rules = readIndex(record, inflectionAt, limits.entries)
    } catch {
      // An inflection layout we cannot read still leaves the headwords usable.
    }
  }

  const exth = exthRecords(header)
  const said = (id: number) => exth.get(id)?.toString('utf8').replace(/\0+$/, '').trim() ?? ''
  const nameAt = header.readUInt32BE(84)
  const fullName = header.toString('utf8', nameAt, nameAt + header.readUInt32BE(88))
  const imageStart = header.readUInt32BE(108)
  return {
    entries,
    rules,
    text,
    decoder,
    record,
    count,
    imageStart,
    title: said(503) || fullName.replace(/\0+$/, '').trim(),
    description: said(103) || said(100),
    date: said(106),
    input: said(531),
    output: said(532),
  }
}

export function openMobi(book: StagedFile, limits: Limits): ImportSource {
  let parsed: ReturnType<typeof parse>
  try {
    parsed = parse(book.path, limits)
  } catch (error) {
    if (error instanceof ImportError) throw error
    throw invalid()
  }
  const { entries, rules, text, decoder } = parsed
  const starts = entries
    .flatMap((e) => (e.start === undefined ? [] : [e.start]))
    .sort((a, b) => a - b)
  /** The index of the last start at or before `position`. */
  const startAt = (position: number): number => {
    let low = 0
    let high = starts.length - 1
    while (low <= high) {
      const middle = (low + high) >> 1
      if (starts[middle]! <= position) low = middle + 1
      else high = middle - 1
    }
    return high
  }
  const wordAt = new Map<number, string>()
  for (const e of entries) if (e.start !== undefined) wordAt.set(e.start, e.word)

  const article = (e: (typeof entries)[number]): string | null => {
    if (e.start === undefined) return null
    // Without a stored length an entry runs to where the next one starts.
    const end = e.length ? e.start + e.length : (starts[startAt(e.start) + 1] ?? text.length)
    if (e.start > end || end > text.length || end - e.start > limits.articleBytes) return null
    return decoder.decode(text.subarray(e.start, end))
  }
  const forms = (e: (typeof entries)[number]): string[] => {
    const out = new Set<string>()
    for (const group of e.inflections) {
      for (const reference of rules[group]?.tags().get(26) ?? []) {
        const rule = rules[reference]
        const form = rule && applyInflection(e.key, rule.key)
        const word = form ? decoder.decode(form).trim() : ''
        // eslint-disable-next-line no-control-regex
        if (word && word !== e.word && !NOT_WORDS.has(word) && !/[\u0000-\u001f]/.test(word))
          out.add(word)
        if (out.size >= 500) return [...out]
      }
    }
    return [...out]
  }

  return {
    format: 'mobi',
    name: parsed.title || book.name.replace(/\.[^.]+$/, ''),
    description: parsed.description.replace(/<[^>]*>/g, ' '),
    url: '',
    version: parsed.date,
    entries: entries.length,
    contentFormat: 'html',
    languages: { learning: parsed.input, target: parsed.output },
    sample() {
      const words: string[] = []
      let sampled = ''
      const step = Math.max(1, Math.floor(entries.length / 100))
      for (let i = 0; i < entries.length; i += step) {
        words.push(entries[i]!.word)
        const html = article(entries[i]!)
        if (html && sampled.length < 20_000)
          sampled += `${sanitizeHtml(html).replace(/<[^>]*>/g, ' ')}\n`
      }
      return { words, text: sampled }
    },
    write(writer, _language, progress) {
      const pictures = new Map<number, string | null>()
      let used = 0
      /** Stores the picture a `recindex` points at and returns the name it is kept under. */
      const picture = (n: number): string | null => {
        const known = pictures.get(n)
        if (known !== undefined) return known
        let name: string | null = null
        const at = parsed.imageStart + n - 1
        if (n > 0 && parsed.imageStart !== NONE && at < parsed.count) {
          const data = parsed.record(at)
          const type = imageType(data)
          if (type && data.length <= limits.resourceBytes) {
            used += data.length
            if (used <= limits.resourcesTotalBytes) {
              name = `images/${n}.${type}`
              writer.addResource(name, data)
            }
          }
        }
        pictures.set(n, name)
        return name
      }
      const linked = (html: string): string =>
        html
          .replace(/<img\b[^>]*?\brecindex\s*=\s*["']?(\d+)["']?[^>]*>/gi, (_, n: string) => {
            const name = picture(Number(n))
            return name ? `<img src="${name}">` : ''
          })
          // Links inside a Kindle book point at byte positions; lead them to the entry there.
          .replace(/<a\b[^>]*?\bfilepos\s*=\s*["']?(\d+)["']?[^>]*>/gi, (_, position: string) => {
            const target = wordAt.get(starts[startAt(Number(position))]!)
            return target ? `<a href="entry://${encodeURIComponent(target)}">` : '<a>'
          })
      entries.forEach((e, i) => {
        const html = article(e)
        if (html) writer.add({ word: e.word, content: sanitizeHtml(linked(html)), forms: forms(e) })
        if ((i + 1) % 2000 === 0) progress(i + 1, entries.length)
      })
      progress(entries.length, entries.length)
    },
    close() {},
  }
}
