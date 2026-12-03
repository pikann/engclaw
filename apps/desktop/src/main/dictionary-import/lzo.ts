/** LZO1X decompression into a buffer of the known size, following the published stream format. */
export function lzoDecompress(input: Uint8Array, size: number): Buffer {
  const out = Buffer.alloc(size)
  let ip = 0
  let op = 0
  const bad = (): never => {
    throw new Error('damaged LZO data')
  }
  const byte = (): number => (ip < input.length ? input[ip++]! : bad())
  /** A length that did not fit its field: zeros each add 255. */
  const extended = (base: number): number => {
    let length = base
    let next = byte()
    while (next === 0) {
      length += 255
      if (length > size) bad()
      next = byte()
    }
    return length + next
  }
  const literals = (count: number) => {
    if (ip + count > input.length || op + count > size) bad()
    out.set(input.subarray(ip, ip + count), op)
    ip += count
    op += count
  }
  const copy = (distance: number, length: number) => {
    if (distance > op || op + length > size) bad()
    for (let i = 0; i < length; i++, op++) out[op] = out[op - distance]!
  }

  /** How many literals the previous instruction ended with; 4 stands for a longer run. */
  let state = 0
  if (input[0]! > 17) {
    const count = byte() - 17
    literals(count)
    state = Math.min(count, 4)
  }
  for (;;) {
    const t = byte()
    let length: number
    let distance: number
    let trailing: number
    if (t >= 64) {
      length = t >= 128 ? 5 + ((t >> 5) & 3) : 3 + ((t >> 5) & 1)
      distance = (byte() << 3) + ((t >> 2) & 7) + 1
      trailing = t & 3
    } else if (t >= 16) {
      const field = t >= 32 ? 31 : 7
      length = 2 + (t & field || extended(field))
      const low = byte()
      const word = low | (byte() << 8)
      distance = word >> 2
      trailing = word & 3
      if (t >= 32) distance += 1
      else {
        distance += 16384 + ((t & 8) << 11)
        if (distance === 16384) break
      }
    } else if (state === 0) {
      literals(3 + (t || extended(15)))
      state = 4
      continue
    } else {
      length = state === 4 ? 3 : 2
      distance = (byte() << 2) + (t >> 2) + (state === 4 ? 2049 : 1)
      trailing = t & 3
    }
    copy(distance, length)
    literals(trailing)
    state = trailing
  }
  return op === size ? out : bad()
}
