/* global Buffer */
// The one thing a zip archive is needed for here: reading a file out of a Python wheel, without
// relying on an `unzip` binary being on the build machine. No zip64, no encryption.
import { inflateRawSync } from 'node:zlib'

const END = 0x06054b50
const ENTRY = 0x02014b50

/**
 * The bytes of `name` inside the zip archive `zip`.
 * @param {Buffer} zip
 * @param {string} name
 * @returns {Buffer}
 */
export function unzipEntry(zip, name) {
  // The end record is last, followed only by an optional comment.
  let end = zip.length - 22
  while (end >= 0 && zip.readUInt32LE(end) !== END) end--
  if (end < 0) throw new Error('not a zip archive')
  let at = zip.readUInt32LE(end + 16)
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    if (zip.readUInt32LE(at) !== ENTRY) throw new Error('damaged zip directory')
    const nameLength = zip.readUInt16LE(at + 28)
    if (zip.toString('utf8', at + 46, at + 46 + nameLength) === name) {
      const method = zip.readUInt16LE(at + 10)
      const size = zip.readUInt32LE(at + 20)
      const local = zip.readUInt32LE(at + 42)
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const body = zip.subarray(start, start + size)
      if (method === 0) return Buffer.from(body)
      if (method === 8) return inflateRawSync(body)
      throw new Error(`${name}: unsupported zip compression ${method}`)
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  throw new Error(`${name} is not in the zip archive`)
}
