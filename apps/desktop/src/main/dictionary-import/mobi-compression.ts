/** The two text compressions of MOBI books. */

export function palmDoc(data: Uint8Array, max: number): Buffer {
  const out = Buffer.alloc(max)
  let length = 0
  let at = 0
  const push = (byte: number) => {
    if (length >= max) throw new Error('a text record expands too far')
    out[length++] = byte
  }
  while (at < data.length) {
    const c = data[at++]!
    if (c >= 1 && c <= 8) for (let k = 0; k < c && at < data.length; k++) push(data[at++]!)
    else if (c < 0x80) push(c)
    else if (c >= 0xc0) {
      push(32)
      push(c ^ 0x80)
    } else {
      const pair = ((c << 8) | (data[at++] ?? 0)) & 0x3fff
      const distance = pair >> 3
      if (!distance || distance > length) throw new Error('damaged text record')
      for (let n = (pair & 7) + 3; n > 0; n--) push(out[length - distance]!)
    }
  }
  return out.subarray(0, length)
}

interface Code {
  length: number
  terminal: boolean
  max: number
}

/**
 * HUFF/CDIC: a canonical Huffman code over a dictionary of phrases, some of which are themselves
 * compressed. `huff` is the code table record, `cdics` the phrase records.
 */
export function huffCdic(huff: Buffer, cdics: Buffer[], max: number) {
  const damaged = () => new Error('damaged HUFF/CDIC data')
  if (huff.toString('latin1', 0, 4) !== 'HUFF') throw damaged()
  const top = (value: number, length: number) => (value + 1) * 2 ** (32 - length) - 1
  const first = huff.readUInt32BE(8)
  const second = huff.readUInt32BE(12)
  const short: Code[] = Array.from({ length: 256 }, (_, i) => {
    const value = huff.readUInt32BE(first + 4 * i)
    const length = value & 0x1f
    if (!length) throw damaged()
    return { length, terminal: (value & 0x80) !== 0, max: top(value >>> 8, length) }
  })
  const minimum = [0]
  const maximum = [0]
  for (let length = 1; length <= 32; length++) {
    minimum.push(huff.readUInt32BE(second + 8 * (length - 1)) * 2 ** (32 - length))
    maximum.push(top(huff.readUInt32BE(second + 8 * (length - 1) + 4), length))
  }
  const phrases: { data: Buffer; plain: boolean; busy?: boolean }[] = []
  for (const record of cdics) {
    if (record.toString('latin1', 0, 4) !== 'CDIC') throw damaged()
    const total = record.readUInt32BE(8)
    const bits = record.readUInt32BE(12)
    const here = Math.min(2 ** bits, total - phrases.length)
    for (let i = 0; i < here; i++) {
      const at = 16 + record.readUInt16BE(16 + 2 * i)
      const size = record.readUInt16BE(at)
      phrases.push({
        data: record.subarray(at + 2, at + 2 + (size & 0x7fff)),
        plain: (size & 0x8000) !== 0,
      })
    }
  }

  const unpack = (data: Buffer, depth: number): Buffer => {
    if (depth > 32) throw damaged()
    const padded = Buffer.concat([data, Buffer.alloc(8)])
    let bits = data.length * 8
    let at = 0
    let n = 32
    const parts: Buffer[] = []
    let length = 0
    for (;;) {
      if (n <= 0) {
        at += 4
        n += 32
      }
      const high = padded.readUInt32BE(at)
      const code =
        n === 32 ? high : ((high << (32 - n)) | (padded.readUInt32BE(at + 4) >>> n)) >>> 0
      const entry = short[code >>> 24]!
      let size = entry.length
      let last = entry.max
      if (!entry.terminal) {
        while (size < 32 && code < minimum[size]!) size++
        last = maximum[size]!
      }
      n -= size
      bits -= size
      if (bits < 0) break
      const phrase = phrases[Math.floor((last - code) / 2 ** (32 - size))]
      if (!phrase || phrase.busy) throw damaged()
      if (!phrase.plain) {
        phrase.busy = true
        phrase.data = unpack(phrase.data, depth + 1)
        phrase.plain = true
        phrase.busy = false
      }
      length += phrase.data.length
      if (length > max) throw new Error('a text record expands too far')
      parts.push(phrase.data)
    }
    return Buffer.concat(parts, length)
  }
  return (record: Buffer): Buffer => unpack(record, 0)
}
