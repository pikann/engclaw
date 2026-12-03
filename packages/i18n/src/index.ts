import meta from '../locales/meta.json'
import { checkLocale } from './check'
import { PSEUDO_LOCALE, pseudoLocalize } from './pseudo'

export { PSEUDO_LOCALE, pseudoLocalize, pseudoString } from './pseudo'

type Bundle = Record<string, unknown>

/** Adding a locale = a `locales/<tag>/` folder + one entry in `locales/meta.json`. */
// `glob` comes from the bundler (Vite, Vitest); this package does not depend on Vite's types.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore TS2339 when `vite/client` types are not in scope
const files: Record<string, Bundle> = import.meta.glob('../locales/*/*.json', {
  eager: true,
  import: 'default',
})

/** `guide` holds the pronunciation guidance, so specialist reviewers can handle it on its own. */
export const NAMESPACES = ['common', 'guide', 'main'] as const
export type Namespace = (typeof NAMESPACES)[number]
export type Locale = string
export type TextDirection = 'ltr' | 'rtl'
export interface LocaleMeta {
  /** The language's name in itself, shown in pickers. */
  name: string
  dir: TextDirection
}

export const resources: Record<Locale, Record<Namespace, Bundle>> = {}
for (const [path, bundle] of Object.entries(files)) {
  const [, tag, ns] = /\/locales\/([^/]+)\/([^/]+)\.json$/.exec(path) ?? []
  if (!tag || !ns || !(NAMESPACES as readonly string[]).includes(ns)) continue
  ;(resources[tag] ??= {} as Record<Namespace, Bundle>)[ns as Namespace] = bundle
}

export const LOCALE_META: Record<Locale, LocaleMeta> = meta as Record<Locale, LocaleMeta>
export const DEFAULT_LOCALE: Locale = 'en'
export const DEFAULT_NS = 'common'
export const SUPPORTED_LOCALES: Locale[] = Object.keys(resources).sort((a, b) =>
  a === DEFAULT_LOCALE ? -1 : b === DEFAULT_LOCALE ? 1 : a.localeCompare(b),
)

/**
 * Adds the pseudo-locale (`en-XA`), generated from English, to the registry. For development
 * and tests only: call it before i18next is initialised. Safe to call twice.
 */
export function registerPseudoLocale(): void {
  if (resources[PSEUDO_LOCALE]) return
  const en = resources[DEFAULT_LOCALE]!
  resources[PSEUDO_LOCALE] = Object.fromEntries(
    NAMESPACES.map((ns) => [ns, pseudoLocalize(en[ns])]),
  ) as Record<Namespace, Bundle>
  LOCALE_META[PSEUDO_LOCALE] = { name: 'Pseudo (en-XA)', dir: 'ltr' }
  SUPPORTED_LOCALES.push(PSEUDO_LOCALE)
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(resources, value)
}

export const localeName = (locale: Locale): string => LOCALE_META[locale]?.name ?? locale
/** The script a language is normally written in, as an ISO 15924 code (`Latn`, `Hans`, `Cyrl`). */
export function writingSystem(tag: string): string {
  try {
    return new Intl.Locale(tag).maximize().script ?? ''
  } catch {
    return ''
  }
}

/**
 * Whether text in `source` already reads as `target`: the same language in the same script. So
 * Mandarin (`zh`, Simplified) is already `zh-CN` but not `zh-TW`.
 */
export function isSameLanguage(source: string, target: string): boolean {
  const language = (tag: string): string => tag.split('-')[0]!.toLowerCase()
  return language(source) === language(target) && writingSystem(source) === writingSystem(target)
}

export const localeDir = (locale: Locale): TextDirection => LOCALE_META[locale]?.dir ?? 'ltr'

const canon = (tag: string): string[] => {
  const parts = tag.replace(/_/g, '-').split('-').filter(Boolean)
  return parts.map((p, i) =>
    i === 0
      ? p.toLowerCase()
      : p.length === 4
        ? p[0]!.toUpperCase() + p.slice(1).toLowerCase()
        : p.toUpperCase(),
  )
}

const TRADITIONAL_REGIONS = new Set(['TW', 'HK', 'MO'])

/** Best supported locale for one OS tag (`zh-TW`, `pt_PT`, `sr-Latn-RS`), or undefined. */
export function matchLocale(
  osTag: string,
  supported: readonly Locale[] = SUPPORTED_LOCALES,
): Locale | undefined {
  const [lang, ...rest] = canon(osTag)
  if (!lang) return undefined
  const script = rest.find((p) => p.length === 4)
  const region = rest.find((p) => p.length === 2 || /^\d{3}$/.test(p))
  const has = (t: string): boolean => supported.some((s) => s.toLowerCase() === t.toLowerCase())
  const get = (t: string): Locale | undefined =>
    supported.find((s) => s.toLowerCase() === t.toLowerCase())
  if (lang === 'zh') {
    const trad = script ? script === 'Hant' : region ? TRADITIONAL_REGIONS.has(region) : false
    const order = trad ? ['zh-Hant', 'zh-TW', 'zh-HK'] : ['zh-Hans', 'zh-CN', 'zh-SG']
    for (const t of [...order, 'zh']) if (has(t)) return get(t)
    return undefined
  }
  const candidates = [
    script && region ? `${lang}-${script}-${region}` : '',
    script ? `${lang}-${script}` : '',
    region ? `${lang}-${region}` : '',
    lang,
  ].filter(Boolean)
  for (const c of candidates) if (has(c)) return get(c)
  // `pt-PT` with only `pt-BR` available (or the reverse): any locale of the same language.
  return supported.find((s) => s.toLowerCase().startsWith(`${lang}-`))
}

/**
 * Picks a supported locale from the OS preferred-language list (first match wins).
 * A single string is accepted too; falls back to `en`.
 */
export function resolveLocale(
  osLocales: string | readonly string[] | undefined,
  supported: readonly Locale[] = SUPPORTED_LOCALES,
): Locale {
  const list = typeof osLocales === 'string' ? [osLocales] : (osLocales ?? [])
  for (const tag of list) {
    const hit = matchLocale(tag, supported)
    if (hit) return hit
  }
  return DEFAULT_LOCALE
}

export const i18nOptions = {
  resources,
  fallbackLng: DEFAULT_LOCALE,
  supportedLngs: SUPPORTED_LOCALES,
  ns: NAMESPACES as unknown as string[],
  defaultNS: DEFAULT_NS,
  /** `t('pronunciation.…')` finds the guide strings without naming the namespace. */
  fallbackNS: ['guide'],
  /** An empty translation shows the English text instead of a blank. */
  returnEmptyString: false,
  interpolation: { escapeValue: false },
} as const

/** The language's name in English, for searching ("German" finds Deutsch). */
export function localeEnglishName(locale: Locale): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(locale) ?? locale
  } catch {
    return locale
  }
}

const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')

/**
 * Locales whose native name, English name or tag contains every word of `query`
 * (accents and case ignored). Names that start with the query come first.
 */
export function searchLocales(
  query: string,
  locales: readonly Locale[] = SUPPORTED_LOCALES,
): Locale[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...locales]
  const scored: { locale: Locale; rank: number }[] = []
  for (const locale of locales) {
    const fields = [localeName(locale), localeEnglishName(locale), locale].map(fold)
    const haystack = fields.join(' ')
    if (!words.every((w) => haystack.includes(w))) continue
    scored.push({ locale, rank: fields.some((f) => f.startsWith(words[0]!)) ? 0 : 1 })
  }
  return scored.sort((a, b) => a.rank - b.rank).map((x) => x.locale)
}

/** A language must be at least this much translated to appear in the language pickers. */
export const RELEASE_BAR = 0.9

const completenessCache = new Map<Locale, number>()

/** Share of the English strings a locale has translated, 0..1 (all namespaces together). */
export function localeCompleteness(locale: Locale): number {
  const cached = completenessCache.get(locale)
  if (cached !== undefined) return cached
  const en = resources[DEFAULT_LOCALE]
  const mine = resources[locale]
  let done = 0
  let all = 0
  if (en && mine)
    for (const ns of NAMESPACES) {
      const r = checkLocale(locale, en[ns], mine[ns])
      done += r.translated
      all += r.total
    }
  const value = all === 0 ? 0 : done / all
  completenessCache.set(locale, value)
  return value
}

/**
 * Locales to offer in the pickers: English, the pseudo-locale in development builds, and every
 * language that meets the release bar. A partly translated language stays selectable only by
 * finishing it first, so users never land in a mostly English interface.
 */
export function pickerLocales(bar: number = RELEASE_BAR): Locale[] {
  return SUPPORTED_LOCALES.filter(
    (l) => l === DEFAULT_LOCALE || l === PSEUDO_LOCALE || localeCompleteness(l) >= bar,
  )
}
