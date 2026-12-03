/** Development-only pseudo-locale: English with accents and about 40% extra length, in brackets. */
export const PSEUDO_LOCALE = 'en-XA'

const ACCENTS: Record<string, string> = {
  a: 'á',
  b: 'ƀ',
  c: 'ç',
  d: 'ð',
  e: 'é',
  f: 'ƒ',
  g: 'ĝ',
  h: 'ĥ',
  i: 'í',
  j: 'ĵ',
  k: 'ķ',
  l: 'ļ',
  m: 'ɱ',
  n: 'ñ',
  o: 'ó',
  p: 'þ',
  q: 'ǫ',
  r: 'ŕ',
  s: 'š',
  t: 'ţ',
  u: 'ú',
  v: 'ṽ',
  w: 'ŵ',
  x: 'ẋ',
  y: 'ý',
  z: 'ž',
  A: 'Á',
  B: 'Ɓ',
  C: 'Ç',
  D: 'Ð',
  E: 'É',
  F: 'Ƒ',
  G: 'Ĝ',
  H: 'Ĥ',
  I: 'Í',
  J: 'Ĵ',
  K: 'Ķ',
  L: 'Ļ',
  M: 'Ṁ',
  N: 'Ñ',
  O: 'Ó',
  P: 'Þ',
  Q: 'Ǫ',
  R: 'Ŕ',
  S: 'Š',
  T: 'Ţ',
  U: 'Ú',
  V: 'Ṽ',
  W: 'Ŵ',
  X: 'Ẋ',
  Y: 'Ý',
  Z: 'Ž',
}

/** Placeholders (`{{name}}`, `{{n, number}}`) and `$t(key)` references must stay untouched. */
const KEEP = /(\{\{[^}]*\}\}|\$t\([^)]*\))/

export function pseudoString(value: string): string {
  const out = value
    .split(KEEP)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(/[A-Za-z]+/g, (word) => {
            const accented = [...word].map((c) => ACCENTS[c] ?? c).join('')
            // Longer words get the extra length, so short labels grow too.
            const extra = Math.max(1, Math.ceil(word.length * 0.4))
            return accented + accented.slice(-1).repeat(extra)
          }),
    )
    .join('')
  return `[${out}]`
}

export function pseudoLocalize<T>(value: T): T {
  if (typeof value === 'string') return pseudoString(value) as T
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(
      Object.entries(value as object).map(([k, v]) => [k, pseudoLocalize(v)]),
    ) as T
  return value
}
