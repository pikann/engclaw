/** Pure translation checks shared by CI (`tests/i18n-parity.test.ts`) and `scripts/i18n-report.ts`. */
export type Bundle = Record<string, unknown>

export const PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'] as const
const SUFFIX = new RegExp(`^(.+)_(${PLURAL_CATEGORIES.join('|')})$`)

/** Flattens nested JSON to `a.b.c` -> string. */
export function flatten(o: Bundle, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'object' && v !== null)
      Object.assign(out, flatten(v as Bundle, `${prefix}${k}.`))
    else out[`${prefix}${k}`] = String(v)
  }
  return out
}

export const placeholders = (s: string): string[] =>
  [...new Set([...s.matchAll(/\{\{\s*([^}\s,]+)[^}]*\}\}/g)].map((m) => m[1]!))].sort()

/**
 * Forms added by a newer CLDR than some runtimes ship. CLDR 49 (Bun 1.5 on Linux and Windows) gives
 * Vietnamese `one`; macOS, Node and Electron may still report `other` only.
 */
const NEWER_FORMS: Record<string, string[]> = { vi: ['one'] }

/** Plural categories a locale must provide: `Intl.PluralRules`, plus `NEWER_FORMS` on any runtime. */
export function pluralCategories(tag: string): string[] {
  const reported = new Intl.PluralRules(tag).resolvedOptions().pluralCategories
  return [...new Set([...reported, ...(NEWER_FORMS[tag] ?? [])])].sort()
}

const split = (key: string): { base: string; cat?: string } => {
  const m = SUFFIX.exec(key)
  return m ? { base: m[1]!, cat: m[2]! } : { base: key }
}

/** Groups flat keys into `base -> { plain? , forms: category -> key }`. */
function groups(
  flat: Record<string, string>,
): Map<string, { plain?: string; forms: Map<string, string> }> {
  const g = new Map<string, { plain?: string; forms: Map<string, string> }>()
  for (const key of Object.keys(flat)) {
    const { base, cat } = split(key)
    const e: { plain?: string; forms: Map<string, string> } = g.get(base) ?? { forms: new Map() }
    if (cat) e.forms.set(cat, key)
    else e.plain = key
    g.set(base, e)
  }
  return g
}

export interface Report {
  problems: string[]
  /** Source (English) strings the locale has translated, 0..1. */
  completeness: number
  translated: number
  total: number
}

/**
 * Checks `locale` against the source `en` bundle.
 * Missing keys are allowed (they fall back to English) and lower `completeness`;
 * unknown keys, empty values, changed placeholders and wrong plural forms are problems.
 */
export function checkLocale(tag: string, source: Bundle, locale: Bundle, sourceTag = 'en'): Report {
  const src = flatten(source)
  const loc = flatten(locale)
  const srcG = groups(src)
  const locG = groups(loc)
  const need = pluralCategories(tag)
  const problems: string[] = []
  let total = 0
  let translated = 0

  for (const [base, s] of srcG) {
    total++
    const l = locG.get(base)
    const isPlural = s.forms.size > 0
    const srcKeys = isPlural ? [...s.forms.values()] : [s.plain!]
    const union = [...new Set(srcKeys.flatMap((k) => placeholders(src[k]!)))].sort()
    const required = placeholders(src[isPlural ? (s.forms.get('other') ?? srcKeys[0]!) : s.plain!]!)
    if (!l) continue
    const present = isPlural ? [...l.forms.keys()].sort() : l.plain ? ['plain'] : []
    if (isPlural) {
      if (l.plain) problems.push(`${base}: plain key where plural forms are expected`)
      const wrong = present.length > 0 && present.join() !== need.join()
      if (wrong) problems.push(`${base}: plural forms [${present}] but ${tag} needs [${need}]`)
      else if (present.length) translated++
    } else {
      if (l.forms.size) problems.push(`${base}: plural forms where a plain key is expected`)
      else if (l.plain) translated++
    }
    for (const key of isPlural ? l.forms.values() : l.plain ? [l.plain] : []) {
      const v = loc[key]!
      if (v.trim() === '') problems.push(`${key}: empty value`)
      const got = placeholders(v)
      const unknown = got.filter((p) => !union.includes(p))
      // A plural form may leave out `count` (e.g. "one" -> "a single word"), nothing else.
      const missing = required.filter((p) => !got.includes(p) && !(isPlural && p === 'count'))
      if (unknown.length || missing.length)
        problems.push(
          `${key}: placeholders {{${got.join('}}, {{')}}} differ from ${sourceTag} {{${required.join('}}, {{')}}}`,
        )
    }
  }
  for (const [base, l] of locG) {
    if (!srcG.has(base)) {
      problems.push(`${[...l.forms.values(), ...(l.plain ? [l.plain] : [])][0]}: unknown key`)
    }
  }
  return { problems, completeness: total === 0 ? 1 : translated / total, translated, total }
}
