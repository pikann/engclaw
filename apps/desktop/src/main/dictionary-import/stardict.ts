import {
  closeSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
  createReadStream,
  createWriteStream,
} from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { createGunzip, gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { escapeHtml, resourceName, sanitizeHtml, type ContentFormat } from '@engclaw/dictionary'
import { byteLimit } from './archive'
import { ImportError, type ImportSource, type Limits, type StagedFile } from './common'

/** Field types whose text carries markup. */
const MARKUP = new Set(['h', 'g', 'x'])
/** Field types shown as the article; `t` and `y` are pronunciations. */
const TEXT = new Set(['m', 'l', 'g', 'x', 'k', 'w', 'h', 'n'])
const PHONETIC = new Set(['t', 'y'])

function parseIfo(text: string): Map<string, string> {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  if (!lines[0]?.startsWith("StarDict's dict ifo file"))
    throw new ImportError('invalid', 'not a StarDict .ifo file')
  return new Map(
    lines.slice(1).flatMap((line) => {
      const at = line.indexOf('=')
      return at > 0 ? [[line.slice(0, at).trim(), line.slice(at + 1).trim()] as const] : []
    }),
  )
}

interface Field {
  type: string
  data: Buffer
}

/** Splits one article into its typed fields, following `sametypesequence` when there is one. */
export function readFields(article: Buffer, sequence: string): Field[] {
  const fields: Field[] = []
  let at = 0
  for (let i = 0; at < article.length; i++) {
    const type = sequence ? sequence[i] : String.fromCharCode(article[at++]!)
    if (!type) break
    const last = sequence !== '' && i === sequence.length - 1
    let end: number
    if (type >= 'A' && type <= 'Z') {
      if (!last) {
        if (at + 4 > article.length) break
        end = at + 4 + article.readUInt32BE(at)
        at += 4
      } else end = article.length
      fields.push({ type, data: article.subarray(at, end) })
    } else {
      const nul = last ? -1 : article.indexOf(0, at)
      end = nul < 0 ? article.length : nul
      fields.push({ type, data: article.subarray(at, end) })
      end++
    }
    at = end
  }
  return fields
}

function render(fields: Field[], format: ContentFormat): { content: string; readings: string[] } {
  const readings: string[] = []
  const parts: string[] = []
  for (const { type, data } of fields) {
    if (!TEXT.has(type) && !PHONETIC.has(type)) continue
    const text = data.toString('utf8').replace(/\0+$/, '').trim()
    if (!text) continue
    if (PHONETIC.has(type)) readings.push(text.slice(0, 200))
    else if (format === 'text') parts.push(text)
    else if (MARKUP.has(type))
      parts.push(
        sanitizeHtml(
          // XDXF's cross-reference element is a link to another entry.
          text.replace(
            /<kref>([^<]*)<\/kref>/g,
            (_, word: string) => `<a href="bword://${encodeURIComponent(word)}">${word}</a>`,
          ),
        ),
      )
    else parts.push(escapeHtml(text).replace(/\r?\n/g, '<br>'))
  }
  return { content: parts.join(format === 'text' ? '\n\n' : '<br>'), readings }
}

const find = (files: StagedFile[], ...names: string[]): StagedFile | undefined => {
  for (const name of names) {
    const found = files.find((f) => f.name.toLowerCase() === name.toLowerCase())
    if (found) return found
  }
  return undefined
}

function readLimited(file: StagedFile, max: number): Buffer {
  const gz = /\.(gz|dz)$/i.test(file.name)
  if (statSync(file.path).size > max)
    throw new ImportError('too-large', `${file.name} is too large`)
  const data = readFileSync(file.path)
  if (!gz) return data
  try {
    return gunzipSync(data, { maxOutputLength: max })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE')
      throw new ImportError('too-large', `${file.name} expands too far`)
    throw new ImportError('invalid', `${file.name} is damaged`)
  }
}

/** Opens a StarDict dictionary: `.ifo`, `.idx(.gz)`, `.dict(.dz)` and an optional `.syn`. */
export async function openStarDict(
  ifo: StagedFile,
  files: StagedFile[],
  workDirectory: string,
  limits: Limits,
): Promise<ImportSource> {
  const base = ifo.name.slice(0, -'.ifo'.length)
  const info = parseIfo(readLimited(ifo, 1024 * 1024).toString('utf8'))
  const idxFile = find(files, `${base}.idx`, `${base}.idx.gz`)
  const dictFile = find(files, `${base}.dict`, `${base}.dict.dz`)
  if (!idxFile || !dictFile)
    throw new ImportError('invalid', 'the .idx and .dict files must be next to the .ifo file')
  const synFile = find(files, `${base}.syn`)
  const idx = readLimited(idxFile, limits.indexBytes)
  const wide = info.get('idxoffsetbits') === '64'

  let dictPath = dictFile.path
  if (/\.dz$/i.test(dictFile.name)) {
    // dictzip is ordinary gzip: expand it once and read articles by position.
    dictPath = join(workDirectory, 'dict.expanded')
    try {
      await pipeline(
        createReadStream(dictFile.path),
        createGunzip(),
        byteLimit(limits.totalBytes),
        createWriteStream(dictPath),
      )
    } catch (error) {
      if (error instanceof ImportError) throw error
      throw new ImportError('invalid', `${dictFile.name} is damaged`)
    }
  }
  const dictSize = statSync(dictPath).size
  if (dictSize > limits.totalBytes)
    throw new ImportError('too-large', 'the dictionary is too large')

  interface Row {
    word: string
    offset: number
    size: number
  }
  function* rows(): Generator<Row> {
    const tail = wide ? 12 : 8
    let at = 0
    let n = 0
    while (at < idx.length) {
      const nul = idx.indexOf(0, at)
      if (nul < 0 || nul + 1 + tail > idx.length)
        throw new ImportError('invalid', 'the .idx file is cut short')
      if (nul - at > limits.headwordBytes)
        throw new ImportError('invalid', 'a headword is too long')
      if (++n > limits.entries) throw new ImportError('too-large', 'too many entries')
      const word = idx.toString('utf8', at, nul)
      const offset = wide ? Number(idx.readBigUInt64BE(nul + 1)) : idx.readUInt32BE(nul + 1)
      const size = idx.readUInt32BE(nul + tail - 3)
      if (offset + size > dictSize)
        throw new ImportError('invalid', 'an entry points outside the .dict file')
      yield { word, offset, size }
      at = nul + 1 + tail
    }
  }
  let total = 0
  for (const it = rows(); !it.next().done;) total++

  const handle = openSync(dictPath, 'r')
  const article = (row: Row): Buffer => {
    const buffer = Buffer.alloc(row.size)
    readSync(handle, buffer, 0, row.size, row.offset)
    return buffer
  }
  const sequence = info.get('sametypesequence') ?? ''
  const contentFormat: ContentFormat =
    sequence && ![...sequence].some((t) => MARKUP.has(t)) ? 'text' : 'html'

  return {
    format: 'stardict',
    name: info.get('bookname') || base.split('/').pop()!,
    description: info.get('description') ?? info.get('author') ?? '',
    url: info.get('website') ?? '',
    version: info.get('date') ?? '',
    entries: total,
    contentFormat,
    sample() {
      const words: string[] = []
      let text = ''
      const step = Math.max(1, Math.floor(total / 100))
      let i = 0
      for (const row of rows()) {
        if (i++ % step || row.size > limits.articleBytes) continue
        words.push(row.word)
        if (text.length < 20_000)
          text += `${render(readFields(article(row), sequence), 'text').content}\n`
      }
      return { words, text }
    },
    write(writer, _language, progress) {
      /** The entry written for each `.idx` row, for the synonym file; 0 when skipped. */
      const written = new Int32Array(total)
      let i = 0
      for (const row of rows()) {
        if (row.size <= limits.articleBytes) {
          const { content, readings } = render(readFields(article(row), sequence), contentFormat)
          written[i] = writer.add({ word: row.word, content, readings }) ?? 0
        }
        if (++i % 2000 === 0) progress(i, total)
      }
      if (synFile) {
        const syn = readLimited(synFile, limits.indexBytes)
        for (let at = 0, n = 0; at < syn.length; n++) {
          const nul = syn.indexOf(0, at)
          if (nul < 0 || nul + 5 > syn.length || n > limits.entries) break
          const id = written[syn.readUInt32BE(nul + 1)]
          if (id && nul - at <= limits.headwordBytes)
            writer.addForm(id, syn.toString('utf8', at, nul))
          at = nul + 5
        }
      }
      let used = 0
      for (const file of files) {
        const at = file.name.toLowerCase().indexOf('res/')
        if (at < 0 || (at > 0 && file.name[at - 1] !== '/')) continue
        const name = resourceName(file.name.slice(at + 4))
        const bytes = statSync(file.path).size
        if (!name || bytes > limits.resourceBytes) continue
        used += bytes
        if (used > limits.resourcesTotalBytes) break
        writer.addResource(name, readFileSync(file.path))
      }
      progress(total, total)
    },
    close: () => closeSync(handle),
  }
}
