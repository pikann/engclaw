import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { unzipEntry } from './unzip.mjs'

/** A zip archive of the given files, each stored as is or deflated. */
function zip(files: { name: string; data: Buffer; deflate: boolean }[]): Buffer {
  const parts: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0
  for (const f of files) {
    const name = Buffer.from(f.name)
    const body = f.deflate ? deflateRawSync(f.data) : f.data
    const method = f.deflate ? 8 : 0
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(f.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(f.data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    parts.push(local, name, body)
    directory.push(central, name)
    offset += local.length + name.length + body.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(Buffer.concat(directory).length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, ...directory, end])
}

describe('unzipEntry', () => {
  const model = Buffer.from('model bytes '.repeat(50))
  const archive = zip([
    { name: 'pkg/__init__.py', data: Buffer.from('x = 1'), deflate: false },
    { name: 'pkg/model.onnx', data: model, deflate: true },
  ])

  it('returns the named file, deflated or stored', () => {
    expect(unzipEntry(archive, 'pkg/model.onnx')).toEqual(model)
    expect(unzipEntry(archive, 'pkg/__init__.py').toString()).toBe('x = 1')
  })

  it('fails on a missing file and on bytes that are no archive', () => {
    expect(() => unzipEntry(archive, 'pkg/other')).toThrow('pkg/other')
    expect(() => unzipEntry(Buffer.from('not a zip'), 'pkg/model.onnx')).toThrow('zip')
  })
})
