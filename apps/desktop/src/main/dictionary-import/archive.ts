/**
 * Reads zip and tar archives. Member names are only ever matched against: what is extracted is
 * written under names chosen here, inside the work folder, so no archive can write elsewhere.
 */
import {
  createReadStream,
  createWriteStream,
  openSync,
  readSync,
  closeSync,
  statSync,
} from 'node:fs'
import { join } from 'node:path'
import { PassThrough, Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createInflateRaw } from 'node:zlib'
import unbzip2 from 'unbzip2-stream'
import { XzReadableStream } from 'xz-decompress'
import { ImportError, type Limits, type Progress, type StagedFile } from './common'

export const ARCHIVE_PATTERN = /\.(zip|tar|tar\.gz|tgz|tar\.bz2|tbz2|tar\.xz|txz)$/i
/** The members worth extracting: dictionary files and what sits beside them. */
const WANTED = /\.(ifo|idx|idx\.gz|dict|dict\.dz|syn|mdx|mdd|mobi|prc|azw|css)$|(^|\/)res\/[^/]/i

/** Passes bytes through until more than `max` have gone by. */
export function byteLimit(max: number, used: { bytes: number } = { bytes: 0 }): Transform {
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      used.bytes += chunk.length
      if (used.bytes > max) done(new ImportError('too-large', 'the dictionary is too large'))
      else done(null, chunk)
    },
  })
}

/** A member name as a clean relative path; null for one that tries to leave the archive. */
export function memberName(raw: string): string | null {
  const parts = raw
    .replace(/\\/g, '/')
    .split('/')
    .filter((p) => p && p !== '.')
  if (!parts.length || parts.includes('..') || /^[a-z]:$/i.test(parts[0]!)) return null
  return parts.join('/')
}

const extension = (name: string): string =>
  /(\.(?:idx\.gz|dict\.dz|[a-z0-9]{1,8}))$/i.exec(name)?.[1]?.toLowerCase() ?? ''

class Extraction {
  readonly files: StagedFile[] = []
  private readonly used = { bytes: 0 }
  private members = 0

  constructor(
    private readonly directory: string,
    private readonly limits: Limits,
  ) {}

  /** Counts a member and says where to put it; null when it is not wanted. */
  place(raw: string): { name: string; path: string } | null {
    if (++this.members > this.limits.archiveMembers)
      throw new ImportError('too-large', 'the archive holds too many files')
    const name = memberName(raw)
    if (!name || !WANTED.test(name)) return null
    return { name, path: join(this.directory, `member-${this.files.length}${extension(name)}`) }
  }

  async save(file: StagedFile, source: Readable[] | Transform[]): Promise<void> {
    await pipeline([
      ...source,
      byteLimit(this.limits.totalBytes, this.used),
      createWriteStream(file.path, { flags: 'wx' }),
    ] as unknown as [Readable, NodeJS.WritableStream])
    this.files.push(file)
  }
}

function readAt(handle: number, position: number, length: number): Buffer {
  const buffer = Buffer.alloc(length)
  if (readSync(handle, buffer, 0, length, position) !== length)
    throw new ImportError('invalid', 'the archive is cut short')
  return buffer
}

async function extractZip(path: string, out: Extraction, progress: Progress): Promise<void> {
  const size = statSync(path).size
  const handle = openSync(path, 'r')
  try {
    const tail = readAt(handle, Math.max(0, size - 65_557), Math.min(size, 65_557))
    const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
    if (end < 0) throw new ImportError('invalid', 'not a zip archive')
    const count = tail.readUInt16LE(end + 10)
    const length = tail.readUInt32LE(end + 12)
    const start = tail.readUInt32LE(end + 16)
    if (count === 0xffff || start === 0xffffffff)
      throw new ImportError('unsupported', 'this zip archive is too large; unpack it first')
    if (start + length > size) throw new ImportError('invalid', 'the archive is cut short')
    const directory = readAt(handle, start, length)
    let at = 0
    for (let i = 0; i < count; i++) {
      if (at + 46 > directory.length || directory.readUInt32LE(at) !== 0x02014b50)
        throw new ImportError('invalid', 'the zip directory is damaged')
      const flags = directory.readUInt16LE(at + 8)
      const method = directory.readUInt16LE(at + 10)
      const compressed = directory.readUInt32LE(at + 20)
      const nameLength = directory.readUInt16LE(at + 28)
      const local = directory.readUInt32LE(at + 42)
      const raw = directory.toString('utf8', at + 46, at + 46 + nameLength)
      at += 46 + nameLength + directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32)
      progress(i, count)
      if (raw.endsWith('/')) continue
      const file = out.place(raw)
      if (!file) continue
      if (flags & 1) throw new ImportError('protected', 'the archive is password protected')
      if (method !== 0 && method !== 8)
        throw new ImportError('unsupported', 'unsupported zip compression')
      const header = readAt(handle, local, 30)
      const from = local + 30 + header.readUInt16LE(26) + header.readUInt16LE(28)
      if (from + compressed > size) throw new ImportError('invalid', 'the archive is cut short')
      const data = compressed
        ? createReadStream(path, { start: from, end: from + compressed - 1 })
        : Readable.from([])
      await out.save(
        file,
        method === 8 ? [data, createInflateRaw() as unknown as Readable] : [data],
      )
    }
  } finally {
    closeSync(handle)
  }
}

function tarStream(path: string): Readable {
  const file = createReadStream(path)
  const through = (next: NodeJS.ReadWriteStream): Readable => {
    file.on('error', (e) => next.emit('error', e))
    return file.pipe(next) as unknown as Readable
  }
  if (/\.(tar\.gz|tgz)$/i.test(path)) return through(createGunzip())
  if (/\.(tar\.bz2|tbz2)$/i.test(path)) {
    // An old-style stream: pass it on through a modern one that can be read in a loop.
    const out = new PassThrough()
    const decoder = unbzip2()
    decoder.on('error', (e) => out.destroy(e as Error))
    through(decoder).pipe(out)
    return out
  }
  if (/\.(tar\.xz|txz)$/i.test(path)) {
    const web = new XzReadableStream(Readable.toWeb(file) as ReadableStream<Uint8Array>)
    return Readable.fromWeb(web as Parameters<typeof Readable.fromWeb>[0])
  }
  return file
}

/** Reads exact byte counts from a stream, a chunk at a time. */
class Reader {
  private buffer: Buffer = Buffer.alloc(0)
  private readonly chunks: AsyncIterator<Uint8Array>
  constructor(stream: Readable) {
    this.chunks = stream[Symbol.asyncIterator]() as AsyncIterator<Uint8Array>
  }
  /** Up to `max` bytes; empty at the end of the stream. */
  async some(max: number): Promise<Buffer> {
    if (!this.buffer.length) {
      const next = await this.chunks.next()
      if (next.done) return this.buffer
      this.buffer = Buffer.from(next.value)
    }
    const part = this.buffer.subarray(0, max)
    this.buffer = this.buffer.subarray(part.length)
    return part
  }
  async exactly(length: number): Promise<Buffer | null> {
    const parts: Buffer[] = []
    for (let left = length; left > 0;) {
      const part = await this.some(left)
      if (!part.length) return null
      parts.push(part)
      left -= part.length
    }
    return Buffer.concat(parts)
  }
  async *take(length: number): AsyncGenerator<Buffer> {
    for (let left = length; left > 0;) {
      const part = await this.some(left)
      if (!part.length) throw new ImportError('invalid', 'the archive is cut short')
      left -= part.length
      yield part
    }
  }
  async skip(length: number): Promise<void> {
    const parts = this.take(length)
    while (!(await parts.next()).done) continue
  }
}

const text = (block: Buffer, from: number, length: number): string => {
  const field = block.subarray(from, from + length)
  const nul = field.indexOf(0)
  return field.toString('utf8', 0, nul < 0 ? field.length : nul)
}

async function extractTar(
  path: string,
  out: Extraction,
  limits: Limits,
  progress: Progress,
): Promise<void> {
  const stream = tarStream(path)
  const reader = new Reader(stream)
  let longName: string | undefined
  let total = 0
  try {
    for (let n = 0; ; n++) {
      const header = await reader.exactly(512)
      if (!header || header.every((b) => b === 0)) break
      const size = Number.parseInt(text(header, 124, 12).trim() || '0', 8)
      if (!Number.isSafeInteger(size) || size < 0)
        throw new ImportError('invalid', 'not a tar archive')
      total += size
      if (total > limits.totalBytes)
        throw new ImportError('too-large', 'the archive expands too far')
      const type = String.fromCharCode(header[156]!)
      const padding = (512 - (size % 512)) % 512
      if (type === 'L' || type === 'x') {
        if (size > 65_536) throw new ImportError('invalid', 'a file name is too long')
        const data = (await reader.exactly(size))?.toString('utf8') ?? ''
        longName = type === 'L' ? data.replace(/\0+$/, '') : /\d+ path=([^\n]*)\n/.exec(data)?.[1]
        await reader.skip(padding)
        continue
      }
      const prefix = text(header, 257, 5) === 'ustar' ? text(header, 345, 155) : ''
      const raw = longName ?? [prefix, text(header, 0, 100)].filter(Boolean).join('/')
      longName = undefined
      // Only plain files: links and devices are never created.
      const file = type === '0' || type === '\0' ? out.place(raw) : null
      if (file) await out.save(file, [Readable.from(reader.take(size))])
      else await reader.skip(size)
      await reader.skip(padding)
      progress(n, 0)
    }
  } catch (error) {
    if (error instanceof ImportError) throw error
    throw new ImportError('invalid', 'the archive is damaged')
  } finally {
    stream.destroy()
  }
}

export async function extractArchive(
  path: string,
  directory: string,
  limits: Limits,
  progress: Progress = () => {},
): Promise<StagedFile[]> {
  const out = new Extraction(directory, limits)
  try {
    if (/\.zip$/i.test(path)) await extractZip(path, out, progress)
    else await extractTar(path, out, limits, progress)
  } catch (error) {
    if (error instanceof ImportError) throw error
    throw new ImportError('invalid', 'the archive is damaged')
  }
  return out.files
}
