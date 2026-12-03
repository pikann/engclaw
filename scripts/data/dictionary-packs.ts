/**
 * Pure rules for building downloadable dictionary packs: which pairs exist, what is taken from
 * each source, how sources are merged and which pairs pass the quality bar (D66).
 * Sources and licences: `docs` on the project board, "Dictionary Coverage Spike".
 */
import type { PackSense, SourceEntry, SourceLanguage } from '../../packages/dictionary/src'

/** The share of the 5,000 most common words a pack must cover (owner decision D66). */
export const QUALITY_BAR: Record<SourceLanguage, number> = { en: 0.7, zh: 0.6 }
export const COMMON_WORDS = 5000

const MAX_SENSES = 24
const MAX_DEFINITION = 600
const MAX_TRANSLATIONS = 12
const MAX_FORMS = 40

export interface PackTarget {
  /** The interface language tag the pack is written in. */
  language: string
  /** Codes of the English Wiktionary's translation tables. */
  translationCodes: string[]
  /** Keeps only one script of a language written in two (Serbo-Croatian). */
  script?: 'cyrillic' | 'not-cyrillic'
}

const target = (language: string, ...codes: string[]): PackTarget => ({
  language,
  translationCodes: codes.length ? codes : [language],
})

/** One per interface language other than English; `pt` and `zh` serve both regional variants. */
export const ENGLISH_TARGETS: PackTarget[] = [
  target('ar'),
  target('bg'),
  target('bn'),
  target('ca'),
  target('cs'),
  target('da'),
  target('de'),
  target('el'),
  target('es'),
  target('et'),
  target('fa'),
  target('fi'),
  target('fil', 'tl', 'fil'),
  target('fr'),
  target('he'),
  target('hi'),
  { language: 'hr', translationCodes: ['sh', 'hr'], script: 'not-cyrillic' },
  target('hu'),
  target('id'),
  target('it'),
  target('ja'),
  target('ko'),
  target('lt'),
  target('lv'),
  target('mr'),
  target('ms'),
  target('nb', 'nb', 'no'),
  target('nl'),
  target('pl'),
  target('pt'),
  target('ro'),
  target('ru'),
  target('sk'),
  target('sl'),
  { language: 'sr', translationCodes: ['sh', 'sr'], script: 'cyrillic' },
  target('sv'),
  target('sw'),
  target('ta'),
  target('te'),
  target('th'),
  target('tr'),
  target('uk'),
  target('ur'),
  target('vi'),
  target('zh', 'cmn', 'zh'),
]

/** Wiktionary editions kaikki.org extracts, by the pack language they are written in. */
export const EDITIONS = [
  'cs',
  'de',
  'el',
  'es',
  'fr',
  'id',
  'it',
  'ja',
  'ko',
  'ms',
  'nl',
  'pl',
  'pt',
  'ru',
  'th',
  'tr',
  'vi',
  'zh',
] as const

export interface KaikkiSense {
  glosses?: string[]
  tags?: string[]
  form_of?: unknown
  alt_of?: unknown
  translations?: KaikkiTranslation[]
}
export interface KaikkiTranslation {
  code?: string
  lang_code?: string
  word?: string
  sense?: string
}
export interface KaikkiEntry {
  word?: string
  pos?: string
  lang_code?: string
  senses?: KaikkiSense[]
  translations?: KaikkiTranslation[]
  forms?: { form?: string; tags?: string[] }[]
}

const POS: Record<string, string> = { noun: 'n', verb: 'v', adj: 'a', adv: 'r' }
export const shortPos = (pos = ''): string => POS[pos] ?? pos

const clip = (text: string): string => {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > MAX_DEFINITION ? `${clean.slice(0, MAX_DEFINITION)}…` : clean
}

/** Definitions of one edition entry; senses that only point at another form are left out. */
export function definitions(entry: KaikkiEntry): PackSense[] {
  return (entry.senses ?? []).flatMap((sense) => {
    if (sense.form_of || sense.alt_of) return []
    if (sense.tags?.some((t) => t === 'form-of' || t === 'alt-of')) return []
    const gloss = clip(sense.glosses?.at(-1) ?? '')
    return gloss ? [{ pos: shortPos(entry.pos), definition: gloss }] : []
  })
}

const CYRILLIC = /\p{Script=Cyrillic}/u

/** The translation tables of an English entry, one sense of the English word per line. */
export function translations(
  entry: KaikkiEntry,
  targets: readonly PackTarget[],
): Map<string, PackSense[]> {
  const all = [
    ...(entry.translations ?? []),
    ...(entry.senses ?? []).flatMap((s) => s.translations ?? []),
  ]
  const result = new Map<string, PackSense[]>()
  if (!all.length) return result
  for (const t of targets) {
    const bySense = new Map<string, Set<string>>()
    for (const item of all) {
      const code = item.code ?? item.lang_code
      const word = item.word?.trim()
      if (!word || !code || !t.translationCodes.includes(code)) continue
      if (t.script && code === 'sh' && CYRILLIC.test(word) !== (t.script === 'cyrillic')) continue
      const sense = item.sense?.trim() ?? ''
      let words = bySense.get(sense)
      if (!words) bySense.set(sense, (words = new Set()))
      if (words.size < MAX_TRANSLATIONS) words.add(word)
    }
    if (!bySense.size) continue
    result.set(
      t.language,
      [...bySense].map(([sense, words]) => ({
        pos: shortPos(entry.pos),
        definition: clip(`${[...words].join(', ')}${sense ? ` (${sense})` : ''}`),
      })),
    )
  }
  return result
}

const INFLECTION = new Set([
  'plural',
  'past',
  'participle',
  'present',
  'comparative',
  'superlative',
  'third-person',
])
const UNUSUAL = new Set(['obsolete', 'archaic', 'nonstandard', 'misspelling', 'dialectal', 'rare'])

/** The everyday inflected forms of an English entry. */
export function inflections(entry: KaikkiEntry): string[] {
  return (entry.forms ?? []).flatMap(({ form, tags = [] }) =>
    form &&
    /^[\p{L}][\p{L}' -]*$/u.test(form) &&
    form !== entry.word &&
    tags.some((t) => INFLECTION.has(t)) &&
    !tags.some((t) => UNUSUAL.has(t))
      ? [form]
      : [],
  )
}

export interface CedictLine {
  traditional: string
  simplified: string
  pinyin: string
  definitions: string[]
}

/** A line of CC-CEDICT and the dictionaries that share its format (CFDICT, HanDeDict). */
export function parseCedictLine(line: string): CedictLine | null {
  const m = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/.exec(line.replace(/^\uFEFF/, ''))
  if (!m) return null
  return {
    traditional: m[1]!,
    simplified: m[2]!,
    pinyin: m[3]!,
    definitions: m[4]!.split('/').map(clip).filter(Boolean),
  }
}

/** What CC-CEDICT knows about spelling: used to give every Mandarin pack the same search keys. */
export class MandarinSpellings {
  private readonly simplifiedOf = new Map<string, string>()
  private readonly entries = new Map<string, { forms: Set<string>; readings: Set<string> }>()

  add({ traditional, simplified, pinyin }: CedictLine): void {
    if (!this.simplifiedOf.has(traditional)) this.simplifiedOf.set(traditional, simplified)
    let entry = this.entries.get(simplified)
    if (!entry) this.entries.set(simplified, (entry = { forms: new Set(), readings: new Set() }))
    if (traditional !== simplified) entry.forms.add(traditional)
    if (pinyin) entry.readings.add(pinyin)
  }

  has(simplified: string): boolean {
    return this.entries.has(simplified)
  }

  /** The simplified spelling of a headword written either way. */
  headword(word: string): string {
    return this.entries.has(word) ? word : (this.simplifiedOf.get(word) ?? word)
  }

  spelling(simplified: string): { forms: string[]; readings: string[] } {
    const entry = this.entries.get(simplified)
    return { forms: [...(entry?.forms ?? [])], readings: [...(entry?.readings ?? [])] }
  }
}

export interface Draft {
  senses: PackSense[]
  forms: Set<string>
  readings: Set<string>
}

/** Collects one pack's entries from its sources, in the order the sources are given. */
export class PackBuilder {
  private readonly words = new Map<string, Draft>()

  add(word: string, senses: PackSense[], forms: string[] = [], readings: string[] = []): void {
    const clean = word.trim()
    if (!clean || !senses.length) return
    let draft = this.words.get(clean)
    if (!draft)
      this.words.set(clean, (draft = { senses: [], forms: new Set(), readings: new Set() }))
    const known = new Set(draft.senses.map((s) => `${s.pos}\0${s.definition}`))
    for (const sense of senses) {
      const key = `${sense.pos}\0${sense.definition}`
      if (draft.senses.length >= MAX_SENSES || known.has(key)) continue
      known.add(key)
      draft.senses.push(sense)
    }
    for (const form of forms) if (draft.forms.size < MAX_FORMS) draft.forms.add(form)
    for (const reading of readings) draft.readings.add(reading)
  }

  get size(): number {
    return this.words.size
  }

  /** The share of the common words the pack has an entry for. */
  coverage(common: readonly string[]): number {
    if (!common.length) return 0
    const have = new Set([...this.words.keys()].map((w) => w.toLowerCase()))
    return common.filter((w) => have.has(w)).length / common.length
  }

  /** Entries in a fixed order, so the same sources always give the same file. */
  *entries(): Generator<SourceEntry> {
    for (const word of [...this.words.keys()].sort()) {
      const draft = this.words.get(word)!
      yield {
        word,
        forms: [...draft.forms],
        readings: [...draft.readings],
        content: draft.senses,
      }
    }
  }
}

export const passes = (language: SourceLanguage, coverage: number): boolean =>
  coverage >= QUALITY_BAR[language]

/** The most frequent words of a `word count` list that the reference dictionary also has. */
export function commonWords(list: string, known: (word: string) => boolean): string[] {
  const out: string[] = []
  for (const line of list.split('\n')) {
    const word = line.split(' ')[0]!.toLowerCase()
    if (word && known(word)) out.push(word)
    if (out.length >= COMMON_WORDS) break
  }
  return out
}
