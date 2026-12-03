import { flatten, pluralCategories, placeholders, PLURAL_CATEGORIES, type Bundle } from './check'

/** One glossary row (`packages/i18n/glossary.csv`). */
export interface GlossaryTerm {
  source: string
  target: string
  explanation: string
  readOnly: boolean
}

/** One thing to translate: a plain string, or a plural group with the forms the language needs. */
export interface PrefillItem {
  /** Key without the plural suffix. */
  id: string
  plural: boolean
  /** English text by form: `plain`, or the English plural categories. */
  source: Record<string, string>
  /** Forms the answer must contain: `plain`, or the target language's plural categories. */
  need: string[]
}

export interface PrefillRequest {
  tag: string
  items: PrefillItem[]
  glossary: GlossaryTerm[]
}

/** Returns `id -> form -> text`. Implementations talk to a translation service. */
export type Translator = (req: PrefillRequest) => Promise<Record<string, Record<string, string>>>

/**
 * Mouth, tongue and throat instructions teach a physical skill and are easy to get subtly wrong,
 * so they stay in English until a person who knows phonetics has translated them.
 */
export const ARTICULATION =
  /\b(tongue|lips?|mouth|jaw|teeth|tooth|throat|palate|larynx|vocal cords?|airflow|air flow)\b/i

export function parseGlossary(csv: string): GlossaryTerm[] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i]!
    if (quoted) {
      if (c === '"' && csv[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && csv[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      if (row.some((x) => x !== '')) rows.push(row)
      row = []
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  const [header, ...body] = rows
  if (!header) return []
  const col = (name: string) => header.indexOf(name)
  return body.map((r) => ({
    source: r[col('source')] ?? '',
    target: r[col('target')] ?? '',
    explanation: r[col('explanation')] ?? '',
    readOnly: (r[col('flags')] ?? '').includes('read-only'),
  }))
}

export interface PrefillResult {
  /** The merged flat bundle (`a.b.c` -> text), in English key order. */
  flat: Record<string, string>
  /** Keys written by this run. */
  filled: string[]
  skipped: { id: string; reason: string }[]
  rejected: { id: string; reason: string }[]
}

const suffixed = (id: string, cat: string): string => (cat === 'plain' ? id : `${id}_${cat}`)

/** Splits the English source into items and works out which ones the locale still lacks. */
export function planPrefill(
  tag: string,
  source: Bundle,
  locale: Bundle,
): { items: PrefillItem[]; skipped: { id: string; reason: string }[]; order: string[] } {
  const src = flatten(source)
  const loc = flatten(locale)
  const need = pluralCategories(tag)
  const groups = new Map<string, { plain?: string; forms: Record<string, string> }>()
  const order: string[] = []
  for (const key of Object.keys(src)) {
    const m = new RegExp(`^(.+)_(${PLURAL_CATEGORIES.join('|')})$`).exec(key)
    const id = m ? m[1]! : key
    if (!groups.has(id)) {
      groups.set(id, { forms: {} })
      order.push(id)
    }
    const g = groups.get(id)!
    if (m) g.forms[m[2]!] = src[key]!
    else g.plain = src[key]!
  }
  const items: PrefillItem[] = []
  const skipped: { id: string; reason: string }[] = []
  for (const [id, g] of groups) {
    const plural = Object.keys(g.forms).length > 0
    const texts = plural ? g.forms : { plain: g.plain! }
    const forms = plural ? need : ['plain']
    const have = forms.filter((f) => (loc[suffixed(id, f)] ?? '').trim() !== '')
    if (have.length === forms.length) continue // already translated
    if (have.length > 0) {
      skipped.push({ id, reason: 'partly translated by a person; left alone' })
      continue
    }
    if (Object.values(texts).some((t) => ARTICULATION.test(t))) {
      skipped.push({ id, reason: 'mouth or tongue instruction; stays English until reviewed' })
      continue
    }
    if (!Object.values(texts).some((t) => /\p{L}{2,}/u.test(t.replace(/\{\{[^}]*\}\}/g, '')))) {
      skipped.push({ id, reason: 'no translatable words' })
      continue
    }
    items.push({ id, plural, source: texts, need: forms })
  }
  return { items, skipped, order }
}

/** Checks one answer: every needed form, non-empty, placeholders unchanged. Returns the reason it fails. */
export function validateAnswer(
  item: PrefillItem,
  answer: Record<string, string> | undefined,
): string | null {
  if (!answer) return 'no answer'
  const reference = item.source['other'] ?? item.source['plain'] ?? Object.values(item.source)[0]!
  const union = [...new Set(Object.values(item.source).flatMap(placeholders))]
  const required = placeholders(reference)
  for (const form of item.need) {
    const text = answer[form]
    if (typeof text !== 'string' || text.trim() === '') return `missing form "${form}"`
    const got = placeholders(text)
    if (got.some((p) => !union.includes(p))) return `form "${form}" has an unknown placeholder`
    if (required.some((p) => !got.includes(p) && !(item.plural && p === 'count')))
      return `form "${form}" lost a placeholder`
  }
  return null
}

/**
 * Fills only the strings `locale` lacks, using `translator`. Existing, non-empty translations are
 * never touched. Answers that fail validation are rejected and the string stays English.
 */
export async function prefill(opts: {
  tag: string
  source: Bundle
  locale: Bundle
  translator: Translator
  glossary?: GlossaryTerm[]
  batchSize?: number
  limit?: number
}): Promise<PrefillResult> {
  const { tag, source, locale, translator, glossary = [], batchSize = 40, limit } = opts
  const plan = planPrefill(tag, source, locale)
  const items = limit ? plan.items.slice(0, limit) : plan.items
  const loc = flatten(locale)
  const filled: string[] = []
  const rejected: { id: string; reason: string }[] = []
  const additions: Record<string, string> = {}
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize)
    const answers = await translator({ tag, items: batch, glossary })
    for (const item of batch) {
      const answer = answers[item.id]
      const reason = validateAnswer(item, answer)
      if (reason) {
        rejected.push({ id: item.id, reason })
        continue
      }
      for (const form of item.need) {
        const key = suffixed(item.id, form)
        additions[key] = answer![form]!
        filled.push(key)
      }
    }
  }
  // Keep English key order; drop empty placeholders that a person never filled.
  const merged: Record<string, string> = {}
  for (const [k, v] of Object.entries(loc)) if (v.trim() !== '') merged[k] = v
  Object.assign(merged, additions)
  const rank = (key: string): number => {
    const id = key.replace(new RegExp(`_(${PLURAL_CATEGORIES.join('|')})$`), '')
    const at = plan.order.indexOf(id)
    return at === -1 ? plan.order.length : at
  }
  const flat = Object.fromEntries(
    Object.entries(merged).sort(
      (a, b) =>
        rank(a[0]) - rank(b[0]) ||
        PLURAL_CATEGORIES.indexOf(a[0].split('_').pop() as never) -
          PLURAL_CATEGORIES.indexOf(b[0].split('_').pop() as never),
    ),
  )
  return { flat, filled, skipped: plan.skipped, rejected }
}

/** `a.b.c` -> nested object. */
export function unflatten(flat: Record<string, string>): Bundle {
  const out: Bundle = {}
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split('.')
    let cur = out
    for (const p of parts.slice(0, -1)) cur = (cur[p] ??= {}) as Bundle
    cur[parts.at(-1)!] = value
  }
  return out
}

/** The prompt sent to the translation service. */
export function buildPrompt(
  req: PrefillRequest,
  languageName: string,
): { system: string; user: string } {
  const glossary = req.glossary
    .map((g) =>
      g.readOnly
        ? `- "${g.source}": keep exactly as is. ${g.explanation}`
        : `- "${g.source}"${g.target ? ` -> "${g.target}"` : ''}: ${g.explanation}`,
    )
    .join('\n')
  const system = [
    `You translate the interface of Engclaw, a desktop app for learning English and Mandarin pronunciation, from English into ${languageName} (BCP 47: ${req.tag}).`,
    'Rules:',
    '- Keep every {{placeholder}} exactly as written. You may move it, never rename, translate or drop it.',
    '- Do not translate IPA symbols between slashes, pinyin, example words or the product name Engclaw.',
    '- Use natural, concise interface wording, not word-for-word translation.',
    '- For each item return exactly the forms listed in "need". Plural forms are the plural categories of the target language (CLDR).',
    glossary ? `Glossary:\n${glossary}` : '',
    'Answer with JSON only: an object whose keys are the item ids and whose values are objects of form -> translated text.',
  ]
    .filter(Boolean)
    .join('\n')
  const user = JSON.stringify(
    req.items.map(({ id, source, need }) => ({ id, source, need })),
    null,
    1,
  )
  return { system, user }
}
