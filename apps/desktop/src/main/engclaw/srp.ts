import { createHash, createHmac, randomBytes } from 'node:crypto'

/**
 * Secure Remote Password as Cognito's USER_SRP_AUTH uses it: the password never leaves the device,
 * only a proof derived from it. RFC 5054, 3072-bit group, SHA-256.
 */
const N_HEX =
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
  '83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
  'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
  '15728E5A8AAAC42DAD33170D04507A33A85521ABDF1CBA64ECFB850458DBEF0A8AEA71575D060C7DB3970F85A6E1E4C7' +
  'ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6BF12FFA06D98A0864D87602733EC86A64521F2B18177B200C' +
  'BBE117577A615D6C770988C0BAD946E208E24FA074E5AB3143DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF'
export const N = BigInt('0x' + N_HEX)
export const G = 2n

export const sha256 = (data: Buffer | string): Buffer => createHash('sha256').update(data).digest()
export const toBig = (hex: string): bigint => BigInt('0x' + (hex === '' ? '0' : hex))

/** Hex the way Cognito pads it: even length, and a leading 00 when the top bit is set. */
export function padHex(value: bigint | string): string {
  let hex = typeof value === 'bigint' ? value.toString(16) : value
  if (hex.length % 2 === 1) hex = '0' + hex
  else if (/^[89a-f]/i.test(hex)) hex = '00' + hex
  return hex
}

export const hashHex = (hex: string): string =>
  sha256(Buffer.from(hex, 'hex')).toString('hex').padStart(64, '0')
export const mod = (a: bigint, m: bigint): bigint => ((a % m) + m) % m

export function modPow(base: bigint, exp: bigint, m: bigint): bigint {
  let result = 1n
  let b = mod(base, m)
  let e = exp
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m
    b = (b * b) % m
    e >>= 1n
  }
  return result
}

export const K = toBig(hashHex(padHex(N) + padHex(G)))

export interface SrpStart {
  /** Hex of the public value A, sent as `SRP_A`. */
  srpA: string
  /** Private value; keep until the challenge arrives. */
  a: bigint
}

export function srpStart(random: () => Buffer = () => randomBytes(128)): SrpStart {
  for (;;) {
    const a = mod(BigInt('0x' + random().toString('hex')), N)
    const A = modPow(G, a, N)
    if (mod(A, N) !== 0n && a !== 0n) return { srpA: A.toString(16), a }
  }
}

export interface SrpChallenge {
  /** Pool name: what follows the underscore of the user pool id. */
  poolName: string
  userIdForSrp: string
  password: string
  srpB: string
  salt: string
  secretBlock: string
  /** `EEE MMM d HH:mm:ss UTC yyyy`. */
  timestamp: string
}

/** The claim signature Cognito expects in the PASSWORD_VERIFIER response, or null if B is invalid. */
export function srpSignature(start: SrpStart, c: SrpChallenge): string | null {
  const A = modPow(G, start.a, N)
  const B = toBig(c.srpB)
  if (mod(B, N) === 0n) return null
  const u = toBig(hashHex(padHex(A) + padHex(B)))
  if (u === 0n) return null
  const usernamePasswordHash = sha256(`${c.poolName}${c.userIdForSrp}:${c.password}`).toString(
    'hex',
  )
  const x = toBig(hashHex(padHex(c.salt) + usernamePasswordHash))
  const gx = modPow(G, x, N)
  const S = modPow(mod(B - K * gx, N), start.a + u * x, N)
  return claimSignature(u, S, c)
}

/** HKDF-SHA256 of the shared secret (padded u as salt, 16 bytes), then HMAC over the claim. */
export function claimSignature(
  u: bigint,
  S: bigint,
  c: Pick<SrpChallenge, 'poolName' | 'userIdForSrp' | 'secretBlock' | 'timestamp'>,
): string {
  const prk = createHmac('sha256', Buffer.from(padHex(u), 'hex'))
    .update(Buffer.from(padHex(S), 'hex'))
    .digest()
  const hkdf = createHmac('sha256', prk)
    .update(Buffer.concat([Buffer.from('Caldera Derived Key', 'utf8'), Buffer.from([1])]))
    .digest()
    .subarray(0, 16)
  const message = Buffer.concat([
    Buffer.from(c.poolName, 'utf8'),
    Buffer.from(c.userIdForSrp, 'utf8'),
    Buffer.from(c.secretBlock, 'base64'),
    Buffer.from(c.timestamp, 'utf8'),
  ])
  return createHmac('sha256', hkdf).update(message).digest('base64')
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function srpTimestamp(now: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return (
    `${DAYS[now.getUTCDay()]} ${MONTHS[now.getUTCMonth()]} ${now.getUTCDate()} ` +
    `${p(now.getUTCHours())}:${p(now.getUTCMinutes())}:${p(now.getUTCSeconds())} UTC ${now.getUTCFullYear()}`
  )
}
