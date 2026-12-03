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

export interface MobiFixture {
  entries: [word: string, article: string, inflections?: Buffer[]][]
  compression?: 1 | 2 | 17480
  encryption?: number
  dictionary?: boolean
  title?: string
  /** EXTH 531 and 532. */
  languages?: [input: string, output: string]
  images?: Buffer[]
  codepage?: 1252 | 65001
}

const u16 = (n: number): Buffer => {
  const b = Buffer.alloc(2)
  b.writeUInt16BE(n)
  return b
}
const vwi = (n: number): Buffer => {
  const bytes = [(n & 0x7f) | 0x80]
  for (n >>>= 7; n; n >>>= 7) bytes.unshift(n & 0x7f)
  return Buffer.from(bytes)
}

/** An index as two records: the description with its tag table, then the entries. */
function mobiIndex(tags: [number, number, number][], entries: [Buffer, number, number[]][]) {
  const table = Buffer.concat([
    ...tags.map(([tag, per, mask]) => Buffer.from([tag, per, mask, 0])),
    Buffer.from([0, 0, 0, 1]),
  ])
  const main = Buffer.alloc(192)
  main.write('INDX')
  main.writeUInt32BE(192, 4)
  main.writeUInt32BE(1, 24)
  main.writeUInt32BE(1, 164)
  const tagx = Buffer.concat([Buffer.from('TAGX'), u32(12 + table.length), u32(1), table])
  const rows = entries.map(([key, control, values]) =>
    Buffer.concat([Buffer.from([key.length]), key, Buffer.from([control]), ...values.map(vwi)]),
  )
  const head = Buffer.alloc(192)
  head.write('INDX')
  head.writeUInt32BE(192, 4)
  let at = 192
  const offsets = rows.map((row) => {
    const o = u16(at)
    at += row.length
    return o
  })
  head.writeUInt32BE(at, 20)
  head.writeUInt32BE(rows.length, 24)
  return [
    Buffer.concat([main, tagx]),
    Buffer.concat([head, ...rows, Buffer.from('IDXT'), ...offsets]),
  ]
}

/** A HUFF/CDIC pair with eight-bit codes: every byte stands for itself, and `~` for `<br>`. */
function huffTables(): Buffer[] {
  const huff = Buffer.alloc(24 + 1024 + 256)
  huff.write('HUFF')
  huff.writeUInt32BE(24, 4)
  huff.writeUInt32BE(24, 8)
  huff.writeUInt32BE(24 + 1024, 12)
  for (let i = 0; i < 256; i++) huff.writeUInt32BE((255 << 8) | 0x80 | 8, 24 + 4 * i)
  const phrases = Array.from({ length: 256 }, (_, i) => {
    const byte = 255 - i
    const nested = byte === 0x7e
    const data = nested ? Buffer.from('<br>') : Buffer.from([byte])
    return Buffer.concat([u16(data.length | (nested ? 0 : 0x8000)), data])
  })
  let at = 512
  const offsets = phrases.map((p) => {
    const o = u16(at)
    at += p.length
    return o
  })
  const cdic = Buffer.concat([
    Buffer.from('CDIC'),
    u32(16),
    u32(256),
    u32(8),
    ...offsets,
    ...phrases,
  ])
  return [huff, cdic]
}

export function mobi(fixture: MobiFixture): Buffer {
  const compression = fixture.compression ?? 2
  const encode = (s: string) => Buffer.from(s, fixture.codepage === 1252 ? 'latin1' : 'utf8')
  const articles = fixture.entries.map(([, a]) => encode(a))
  const text = Buffer.concat(articles)
  /** PalmDOC with literal runs only: each run of up to eight bytes is announced by its length. */
  const palm = (data: Buffer) => {
    const runs: Buffer[] = []
    for (let i = 0; i < data.length; i += 8) {
      const run = data.subarray(i, i + 8)
      runs.push(Buffer.from([run.length]), run)
    }
    return Buffer.concat(runs)
  }
  const body = compression === 2 ? palm(text) : text

  const rules: Buffer[] = []
  const groups: number[][] = []
  const words = fixture.entries.map(([word, , inflections]) => {
    if (!inflections) return { word, group: -1 }
    const refs = inflections.map((rule) => rules.push(rule) - 1)
    return { word, group: groups.push(refs) - 1 }
  })
  // Group entries come first in the inflection index, the rules after them.
  const inflection = mobiIndex(
    [[26, 1, 0xff]],
    [
      ...groups.map((refs): [Buffer, number, number[]] => [
        Buffer.alloc(0),
        refs.length,
        refs.map((r) => r + groups.length),
      ]),
      ...rules.map((rule): [Buffer, number, number[]] => [rule, 0, []]),
    ],
  )
  let start = 0
  const orth = mobiIndex(
    [
      [1, 1, 1],
      [2, 1, 2],
      [42, 1, 4],
    ],
    words.map(({ word, group }, i): [Buffer, number, number[]] => {
      const values = [start, articles[i]!.length, ...(group < 0 ? [] : [group])]
      start += articles[i]!.length
      return [encode(word), group < 0 ? 3 : 7, values]
    }),
  )

  const huff = compression === 17480 ? huffTables() : []
  const orthAt = 2
  const inflectionAt = orthAt + orth.length
  const huffAt = inflectionAt + inflection.length
  const imageAt = huffAt + huff.length

  const exthItems: [number, string][] = [
    [503, fixture.title ?? 'Tiny Kindle'],
    ...(fixture.languages
      ? ([
          [531, fixture.languages[0]],
          [532, fixture.languages[1]],
        ] as [number, string][])
      : []),
  ]
  const items = exthItems.map(([id, value]) => {
    const data = Buffer.from(value)
    return Buffer.concat([u32(id), u32(8 + data.length), data])
  })
  const exth = Buffer.concat([
    Buffer.from('EXTH'),
    u32(12 + items.reduce((n, i) => n + i.length, 0)),
    u32(items.length),
    ...items,
  ])
  const header = Buffer.alloc(16 + 232)
  header.writeUInt16BE(compression, 0)
  header.writeUInt32BE(text.length, 4)
  header.writeUInt16BE(1, 8)
  header.writeUInt16BE(4096, 10)
  header.writeUInt16BE(fixture.encryption ?? 0, 12)
  header.write('MOBI', 16)
  header.writeUInt32BE(232, 20)
  header.writeUInt32BE(fixture.codepage ?? 65001, 28)
  header.writeUInt32BE(fixture.dictionary === false ? 0xffffffff : orthAt, 40)
  header.writeUInt32BE(rules.length ? inflectionAt : 0xffffffff, 44)
  header.writeUInt32BE(fixture.images ? imageAt : 0xffffffff, 108)
  header.writeUInt32BE(huffAt, 112)
  header.writeUInt32BE(huff.length, 116)
  header.writeUInt32BE(0x40, 128)

  const records = [
    Buffer.concat([header, exth]),
    body,
    ...orth,
    ...inflection,
    ...huff,
    ...(fixture.images ?? []),
  ]
  const pdb = Buffer.alloc(78 + records.length * 8 + 2)
  pdb.write('BOOKMOBI', 60)
  pdb.writeUInt16BE(records.length, 76)
  let at = pdb.length
  records.forEach((r, i) => {
    pdb.writeUInt32BE(at, 78 + i * 8)
    at += r.length
  })
  return Buffer.concat([pdb, ...records])
}
