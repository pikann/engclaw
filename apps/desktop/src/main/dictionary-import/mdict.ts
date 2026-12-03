/**
 * Reads MDict `.mdx` dictionaries and their `.mdd` resources, engine versions 1.x and 2.0. Files
 * flagged as encrypted are refused: nothing here decrypts or unlocks anything.
 *
 * Keys and records are read a block at a time, so a file of millions of entries stays out of
 * memory.
 */
import { closeSync, fstatSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { escapeHtml, resourceName, sanitizeCss, sanitizeHtml } from '@engclaw/dictionary'
import { ImportError, type ImportSource, type Limits, type StagedFile } from './common'
import { lzoDecompress } from './lzo'

const MAX_HEADER = 4 * 1024 * 1024
const MAX_INDEX = 128 * 1024 * 1024
const MAX_BLOCK = 128 * 1024 * 1024
/** Pictures, sounds, fonts and styles; scripts and anything else are left behind. */
const RESOURCE =
  /\.(png|jpe?g|gif|webp|bmp|svg|mp3|ogg|oga|wav|m4a|aac|opus|spx|ttf|otf|woff2?|css)$/
export const STYLE_RESOURCE = '@style.css'

const invalid = (message = 'the MDict file is damaged') => new ImportError('invalid', message)

interface KeyBlock {
  at: number
  size: number
  expanded: number
}
interface RecordBlock extends KeyBlock {
  start: number
}

export function openMdictFile(path: string, resources = false) {
  const handle = openSync(path, 'r')
  const length = fstatSync(handle).size
  const read = (at: number, size: number): Buffer => {
    if (!Number.isSafeInteger(at) || size < 0 || at + size > length) throw invalid()
    const buffer = Buffer.alloc(size)
    readSync(handle, buffer, 0, size, at)
    return buffer
  }
  try {
    const headerLength = read(0, 4).readUInt32BE(0)
    if (headerLength > MAX_HEADER) throw invalid('this is not an MDict file')
    const header = read(4, headerLength).toString('utf16le')
    if (!/<(Dictionary|Library_Data)\b/.test(header)) throw invalid('this is not an MDict file')
    const attributes = new Map(
      [...header.matchAll(/([A-Za-z]+)="([^"]*)"/g)].map((m) => [m[1]!, unescapeXml(m[2]!)]),
    )
    const encrypted = attributes.get('Encrypted') ?? ''
    if (!/^(0|no)?$/i.test(encrypted))
      throw new ImportError('protected', 'this MDict file is encrypted')
    const version = Number(attributes.get('GeneratedByEngineVersion'))
    if (!(version >= 1 && version < 3))
      throw new ImportError('unsupported', 'this MDict version is not supported')
    const declared = (attributes.get('Encoding') ?? '').toUpperCase()
    const encoding = resources
      ? 'utf-16le'
      : /^(GBK|GB2312|GB18030)$/.test(declared)
        ? 'gb18030'
        : declared === 'UTF-16'
          ? 'utf-16le'
          : declared || 'utf-8'
    let decoder: TextDecoder
    try {
      decoder = new TextDecoder(encoding)
    } catch {
      throw new ImportError('unsupported', `unsupported text encoding ${declared}`)
    }
    const unit = decoder.encoding.startsWith('utf-16') ? 2 : 1
    const modern = version >= 2
    const width = modern ? 8 : 4
    const num = (buffer: Buffer, at: number): number => {
      if (at + width > buffer.length) throw invalid()
      const value = modern ? Number(buffer.readBigUInt64BE(at)) : buffer.readUInt32BE(at)
      if (!Number.isSafeInteger(value)) throw invalid()
      return value
    }

    const expand = (block: Buffer, size: number): Buffer => {
      if (size > MAX_BLOCK) throw new ImportError('too-large', 'a block is too large')
      if (block.length < 8) throw invalid()
      const type = block.readUInt32LE(0)
      const body = block.subarray(8)
      let out: Buffer
      try {
        if (type === 0) out = body
        else if (type === 1) out = lzoDecompress(body, size)
        else if (type === 2) out = inflateSync(body, { maxOutputLength: size + 1 })
        else throw invalid('unknown compression')
      } catch (error) {
        if (error instanceof ImportError) throw error
        throw invalid()
      }
      if (out.length !== size) throw invalid()
      return out
    }

    let at = 4 + headerLength + 4
    const sizes = read(at, width * (modern ? 5 : 4))
    const keyBlockCount = num(sizes, 0)
    const entries = num(sizes, width)
    const indexExpanded = modern ? num(sizes, 2 * width) : 0
    const indexLength = num(sizes, (modern ? 3 : 2) * width)
    const keysLength = num(sizes, (modern ? 4 : 3) * width)
    at += sizes.length + (modern ? 4 : 0)
    if (indexLength > MAX_INDEX || keyBlockCount > 1_000_000) throw invalid()
    const rawIndex = read(at, indexLength)
    const index = modern ? expand(rawIndex, indexExpanded) : rawIndex
    at += indexLength

    const keyBlocks: KeyBlock[] = []
    let cursor = 0
    let keyAt = at
    for (let i = 0; i < keyBlockCount; i++) {
      cursor += width
      for (let k = 0; k < 2; k++) {
        const characters = modern ? index.readUInt16BE(cursor) : index.readUInt8(cursor)
        cursor += (modern ? 2 : 1) + (characters + (modern ? 1 : 0)) * unit
      }
      const size = num(index, cursor)
      const expanded = num(index, cursor + width)
      cursor += 2 * width
      keyBlocks.push({ at: keyAt, size, expanded })
      keyAt += size
    }
    at += keysLength

    const recordSizes = read(at, width * 4)
    const recordCount = num(recordSizes, 0)
    const recordIndexLength = num(recordSizes, 2 * width)
    at += recordSizes.length
    if (recordIndexLength > MAX_INDEX || recordIndexLength !== recordCount * 2 * width)
      throw invalid()
    const recordIndex = read(at, recordIndexLength)
    at += recordIndexLength
    const recordBlocks: RecordBlock[] = []
    let start = 0
    for (let i = 0; i < recordCount; i++) {
      const size = num(recordIndex, i * 2 * width)
      const expanded = num(recordIndex, i * 2 * width + width)
      recordBlocks.push({ at, size, expanded, start })
      at += size
      start += expanded
    }
    const total = start

    function* keysOf(block: KeyBlock): Generator<{ word: string; offset: number }> {
      const data = expand(read(block.at, block.size), block.expanded)
      let o = 0
      while (o < data.length) {
        const offset = num(data, o)
        o += width
        let end = o
        while (end < data.length && !(data[end] === 0 && (unit === 1 || data[end + 1] === 0)))
          end += unit
        if (end >= data.length) throw invalid()
        yield { word: decoder.decode(data.subarray(o, end)), offset }
        o = end + unit
      }
    }

    let cached: { block: RecordBlock; data: Buffer } | undefined
    /** The bytes of the record between two offsets; null when it is longer than `max`. */
    const record = (from: number, to: number, max: number): Buffer | null => {
      if (from > to || to > total) throw invalid('an entry points outside the records')
      if (to - from > max) return null
      if (!cached || from < cached.block.start || from >= cached.block.start + cached.data.length) {
        let low = 0
        let high = recordBlocks.length - 1
        while (low < high) {
          const middle = (low + high + 1) >> 1
          if (recordBlocks[middle]!.start <= from) low = middle
          else high = middle - 1
        }
        const block = recordBlocks[low]
        if (!block) throw invalid()
        cached = { block, data: expand(read(block.at, block.size), block.expanded) }
      }
      const offset = from - cached.block.start
      return cached.data.subarray(offset, offset + (to - from))
    }

    /** Every entry in file order; each record ends where the next key's begins. */
    function* walk(max: number): Generator<{ word: string; data: Buffer | null }> {
      let previous: { word: string; offset: number } | undefined
      for (const block of keyBlocks) {
        for (const key of keysOf(block)) {
          if (previous)
            yield { word: previous.word, data: record(previous.offset, key.offset, max) }
          previous = key
        }
      }
      if (previous) yield { word: previous.word, data: record(previous.offset, total, max) }
    }

    return {
      attributes,
      entries,
      walk,
      decode: (data: Buffer) => decoder.decode(data).replace(/\0+$/, ''),
      /** A few entries spread through the file, without reading the rest. */
      *probe(max: number) {
        const step = Math.max(1, Math.floor(keyBlocks.length / 20))
        for (let b = 0; b < keyBlocks.length; b += step) {
          const keys = [...keysOf(keyBlocks[b]!)].slice(0, 11)
          for (let i = 0; i + 1 < keys.length; i += 2)
            yield { word: keys[i]!.word, data: record(keys[i]!.offset, keys[i + 1]!.offset, max) }
        }
      },
      close: () => closeSync(handle),
    }
  } catch (error) {
    closeSync(handle)
    if (error instanceof ImportError) throw error
    throw invalid()
  }
}

function unescapeXml(text: string): string {
  const named: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }
  return text.replace(/&(lt|gt|amp|quot|apos);/g, (_, name: string) => named[name]!)
}

/** Compact dictionaries mark runs of text with a number that names the tags around them. */
function styler(sheet: string): (text: string) => string {
  const lines = sheet.split(/\r?\n/)
  const styles = new Map<string, [string, string]>()
  for (let i = 0; i + 2 < lines.length; i += 3)
    styles.set(lines[i]!.trim(), [lines[i + 1]!, lines[i + 2]!])
  if (!styles.size) return (text) => text
  return (text) => {
    const parts = text.split(/`(\d+)`/)
    let out = parts[0]!
    for (let i = 1; i < parts.length; i += 2) {
      const [open, close] = styles.get(parts[i]!) ?? ['', '']
      out += open + parts[i + 1]! + close
    }
    return out
  }
}

const LINK = /^@@@LINK=([^\r\n\0]*)/

const plain = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function openMdict(mdx: StagedFile, files: StagedFile[], limits: Limits): ImportSource {
  const book = openMdictFile(mdx.path)
  try {
    if (book.entries > limits.entries) throw new ImportError('too-large', 'too many entries')
    const stem = mdx.name.slice(0, -'.mdx'.length)
    const title = plain(book.attributes.get('Title') ?? '')
    const isText = /^text$/i.test(book.attributes.get('Format') ?? '')
    const style = styler(book.attributes.get('StyleSheet') ?? '')
    const companion = (f: StagedFile) =>
      /\.mdd$/i.test(f.name) &&
      f.name.slice(0, stem.length).toLowerCase() === stem.toLowerCase() &&
      /^(\.\d+)?\.mdd$/i.test(f.name.slice(stem.length))

    return {
      format: 'mdict',
      name: title && !/^Title \(No HTML/i.test(title) ? title : stem.split('/').pop()!,
      description: plain(book.attributes.get('Description') ?? ''),
      url: '',
      version: book.attributes.get('CreationDate') ?? '',
      entries: book.entries,
      contentFormat: isText ? 'text' : 'html',
      sample() {
        const words: string[] = []
        let text = ''
        for (const { word, data } of book.probe(limits.articleBytes)) {
          const content = data ? book.decode(data) : ''
          if (!content || LINK.test(content)) continue
          words.push(word)
          if (text.length < 20_000) text += `${plain(sanitizeHtml(content))}\n`
        }
        return { words, text }
      },
      write(writer, _language, progress) {
        let done = 0
        const total = book.entries
        let links: [string, string][] = []
        const tick = () => {
          if (++done % 2000 === 0) progress(Math.min(done, total), total)
        }
        // Articles first, so that the links that follow have something to point at.
        for (const { word, data } of book.walk(limits.articleBytes)) {
          tick()
          if (!data) continue
          const raw = book.decode(data)
          if (LINK.test(raw)) continue
          const text = style(raw).trim()
          writer.add({
            word,
            content: isText
              ? text
              : sanitizeHtml(
                  /<[a-z!/]/i.test(text) ? text : escapeHtml(text).replace(/\n/g, '<br>'),
                ),
          })
        }
        const follow = (word: string, target: string) => {
          if (!writer.addLink(word, target)) links.push([word, target])
        }
        for (const { word, data } of book.walk(limits.articleBytes)) {
          const target = data && data.length < 4096 && LINK.exec(book.decode(data))?.[1]
          if (target) follow(word, target.trim())
        }
        // A link may point at another link; a few rounds settle any honest chain.
        for (let round = 0; round < 4 && links.length; round++) {
          const waiting = links
          links = []
          for (const [word, target] of waiting) follow(word, target)
          if (links.length === waiting.length) break
        }
        writeResources(writer, files, companion, limits)
        progress(total, total)
      },
      close: book.close,
    }
  } catch (error) {
    book.close()
    throw error
  }
}

function writeResources(
  writer: Parameters<ImportSource['write']>[0],
  files: StagedFile[],
  companion: (f: StagedFile) => boolean,
  limits: Limits,
): void {
  let used = 0
  let styles = ''
  const keep = (name: string, data: Buffer) => {
    used += data.length
    if (used > limits.resourcesTotalBytes)
      throw new ImportError('too-large', 'the pictures and sounds are too large')
    if (name.endsWith('.css')) styles += `${sanitizeCss(data.toString('utf8'))}\n`
    else writer.addResource(name, data)
  }
  // A style sheet beside the dictionary overrides nothing but comes first.
  for (const file of files)
    if (/\.css$/i.test(file.name) && statSync(file.path).size <= limits.resourceBytes)
      keep(file.name.toLowerCase(), readFileSync(file.path))
  for (const file of files.filter(companion).sort((a, b) => a.name.localeCompare(b.name))) {
    const data = openMdictFile(file.path, true)
    try {
      for (const item of data.walk(limits.resourceBytes)) {
        const name = resourceName(item.word)
        if (name && item.data && RESOURCE.test(name)) keep(name, item.data)
      }
    } finally {
      data.close()
    }
  }
  if (styles.trim()) writer.addResource(STYLE_RESOURCE, Buffer.from(styles))
}
