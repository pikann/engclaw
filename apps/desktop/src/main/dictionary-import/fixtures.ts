/** Builders for the small dictionaries and archives the import tests use. */
import { crc32, deflateRawSync, deflateSync, gzipSync } from 'node:zlib'

const u32 = (n: number): Buffer => {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
const z = (text: string): Buffer => Buffer.from(`${text}\0`)

export interface StarDictFixture {
  name?: string
  type?: string
  entries: [word: string, article: string][]
  synonyms?: [word: string, index: number][]
  compress?: boolean
}

export function starDict(fixture: StarDictFixture): Record<string, Buffer> {
  const articles = fixture.entries.map(([, a]) => Buffer.from(a))
  let offset = 0
  const idx = Buffer.concat(
    fixture.entries.map(([word], i) => {
      const row = Buffer.concat([z(word), u32(offset), u32(articles[i]!.length)])
      offset += articles[i]!.length
      return row
    }),
  )
  const ifo = [
    "StarDict's dict ifo file",
    'version=2.4.2',
    `bookname=${fixture.name ?? 'Tiny'}`,
    `wordcount=${fixture.entries.length}`,
    `idxfilesize=${idx.length}`,
    `sametypesequence=${fixture.type ?? 'm'}`,
    '',
  ].join('\n')
  const dict = Buffer.concat(articles)
  const files: Record<string, Buffer> = {
    'tiny.ifo': Buffer.from(ifo),
    'tiny.idx': idx,
    ...(fixture.compress ? { 'tiny.dict.dz': gzipSync(dict) } : { 'tiny.dict': dict }),
  }
  if (fixture.synonyms)
    files['tiny.syn'] = Buffer.concat(
      fixture.synonyms.map(([w, i]) => Buffer.concat([z(w), u32(i)])),
    )
  return files
}

export function zip(files: Record<string, Buffer>, flags = 0): Buffer {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, data] of Object.entries(files)) {
    const packed = deflateRawSync(data)
    const label = Buffer.from(name)
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0)
    common.writeUInt16LE(flags, 2)
    common.writeUInt16LE(8, 4)
    common.writeUInt32LE(crc32(data), 10)
    common.writeUInt32LE(packed.length, 14)
    common.writeUInt32LE(data.length, 18)
    common.writeUInt16LE(label.length, 22)
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, label, packed])
    const head = Buffer.alloc(46)
    head.write('PK\x01\x02')
    head.writeUInt16LE(20, 4)
    common.copy(head, 6, 0, 26)
    head.writeUInt32LE(offset, 42)
    central.push(Buffer.concat([head, label]))
    locals.push(local)
    offset += local.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06')
  end.writeUInt16LE(central.length, 8)
  end.writeUInt16LE(central.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

export function tar(files: Record<string, Buffer>): Buffer {
  const blocks = Object.entries(files).flatMap(([name, data]) => {
    const header = Buffer.alloc(512)
    header.write(name, 0)
    header.write(data.length.toString(8).padStart(11, '0'), 124)
    header.write('0', 156)
    header.write('ustar\x0000', 257)
    return [header, data, Buffer.alloc((512 - (data.length % 512)) % 512)]
  })
  return Buffer.concat([...blocks, Buffer.alloc(1024)])
}

export interface MdictFixture {
  entries: [key: string, value: string | Buffer][]
  header?: Record<string, string>
  version?: '1.2' | '2.0'
  /** 0 stored, 1 LZO (a single literal run), 2 zlib. */
  compression?: 0 | 1 | 2
  resources?: boolean
}

/** The shortest valid LZO1X stream: everything as one run of literals, then the end marker. */
function lzoLiterals(data: Buffer): Buffer {
  let rest = data.length - 18
  const length: number[] = [0]
  if (data.length <= 238) length[0] = data.length + 17
  else {
    for (; rest > 255; rest -= 255) length.push(0)
    length.push(rest)
  }
  return Buffer.concat([Buffer.from(length), data, Buffer.from([0x11, 0, 0])])
}

export function mdict(fixture: MdictFixture): Buffer {
  const modern = (fixture.version ?? '2.0') === '2.0'
  const kind = fixture.compression ?? 2
  const encoding = fixture.header?.['Encoding'] ?? 'UTF-8'
  const wide = fixture.resources || encoding === 'UTF-16'
  const text = (s: string) => Buffer.from(s, wide ? 'utf16le' : 'utf8')
  const nul = Buffer.alloc(wide ? 2 : 1)
  const num = (n: number): Buffer => {
    const b = Buffer.alloc(modern ? 8 : 4)
    if (modern) b.writeBigUInt64BE(BigInt(n))
    else b.writeUInt32BE(n)
    return b
  }
  const block = (data: Buffer): Buffer => {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(kind)
    const body = kind === 2 ? deflateSync(data) : kind === 1 ? lzoLiterals(data) : data
    return Buffer.concat([head, body])
  }
  const records = fixture.entries.map(([, v]) =>
    typeof v === 'string' ? Buffer.concat([text(v), nul]) : v,
  )
  let offset = 0
  const keys = Buffer.concat(
    fixture.entries.map(([key], i) => {
      const row = Buffer.concat([num(offset), text(key), nul])
      offset += records[i]!.length
      return row
    }),
  )
  const keyBlock = block(keys)
  const boundary = (key: string) => {
    const length = Buffer.alloc(modern ? 2 : 1)
    if (modern) length.writeUInt16BE(text(key).length / nul.length)
    else length.writeUInt8(text(key).length / nul.length)
    return Buffer.concat([length, text(key), ...(modern ? [nul] : [])])
  }
  const index = Buffer.concat([
    num(fixture.entries.length),
    boundary(fixture.entries[0]![0]),
    boundary(fixture.entries.at(-1)![0]),
    num(keyBlock.length),
    num(keys.length),
  ])
  const head = Buffer.alloc(8)
  head.writeUInt32LE(2)
  const keyIndex = modern ? Buffer.concat([head, deflateSync(index)]) : index
  const all = Buffer.concat(records)
  const recordBlock = block(all)
  const attributes = {
    GeneratedByEngineVersion: fixture.version ?? '2.0',
    Encrypted: 'No',
    ...(fixture.resources ? {} : { Encoding: encoding, Format: 'Html' }),
    ...fixture.header,
  }
  const tag = fixture.resources ? 'Library_Data' : 'Dictionary'
  const header = Buffer.from(
    `<${tag} ${Object.entries(attributes)
      .map(
        ([k, v]) =>
          `${k}="${v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')}"`,
      )
      .join(' ')}/>\r\n\0`,
    'utf16le',
  )
  const check = Buffer.alloc(4)
  return Buffer.concat([
    u32(header.length),
    header,
    check,
    num(1),
    num(fixture.entries.length),
    ...(modern ? [num(index.length)] : []),
    num(keyIndex.length),
    num(keyBlock.length),
    ...(modern ? [check] : []),
    keyIndex,
    keyBlock,
    num(1),
    num(fixture.entries.length),
    num((modern ? 8 : 4) * 2),
    num(recordBlock.length),
    num(recordBlock.length),
    num(all.length),
    recordBlock,
  ])
}
