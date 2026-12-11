import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const b64url = (buf: Buffer): string => buf.toString('base64url')

export const randomToken = (bytes = 32): string => b64url(randomBytes(bytes))

/** RFC 7636 S256 challenge. */
export const challengeOf = (verifier: string): string =>
  b64url(createHash('sha256').update(verifier).digest())

export function sameState(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
