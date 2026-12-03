/** Builders for the small dictionaries and archives the import tests use. */
import { crc32, deflateRawSync, gzipSync } from 'node:zlib'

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
