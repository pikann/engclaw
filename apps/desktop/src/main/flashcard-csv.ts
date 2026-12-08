import { DECK_TEXT_MAX, DeckCardKind, type DeckCard, type DeckExample } from '@engclaw/ipc-contract'

/**
 * A flashcard set as a CSV file to share (ENGC-279): one card per row, content only (no review
 * state). RFC 4180, UTF-8 with a BOM and CRLF so Excel opens it with the right characters.
 */

export const CSV_MAX_BYTES = 5 * 1024 * 1024
export const CSV_MAX_ROWS = 5000

export const CSV_COLUMNS = [
  'text',
  'kind',
  'language',
  'meaning',
  'ipa',
  'note',
  'examples',
  'example_translations',
  'example_notes',
  'example_highlights',
] as const
type Column = (typeof CSV_COLUMNS)[number]

const BOM = '﻿'
const LIMITS = {
  meaning: 1000,
  note: 1000,
  ipa: 200,
  example: 500,
  exampleNote: 300,
  highlight: 200,
  examples: 10,
}

/** A cell a spreadsheet would run as a formula starts with one of these. */
const FORMULA_START = /^[=+\-@\t\r]/u

export type CsvErrorCode = 'EMPTY' | 'TOO_LARGE' | 'TOO_MANY_ROWS' | 'NO_TEXT_COLUMN' | 'NOT_TEXT'

export class CsvError extends Error {
  constructor(readonly code: CsvErrorCode) {
    super(code)
  }
}

/** A card read from a file, ready for `DeckStore.addCard`. */
export interface CsvCard {
  text: string
  kind: DeckCardKind
  language: string
  meaning: string | null
  ipa: string | null
  note: string | null
  examples: DeckExample[]
}

export type CsvSkipReason = 'NO_TEXT' | 'TEXT_TOO_LONG' | 'BAD_KIND' | 'BAD_LANGUAGE' | 'TOO_LONG'

export interface CsvReadResult {
  cards: CsvCard[]
  /** Data rows that were left out, numbered as a spreadsheet shows them (the header is row 1). */
  skipped: { row: number; reason: CsvSkipReason }[]
  /** Rows that repeat a card already read from the file. */
  duplicates: number
}

// ---- cells ---------------------------------------------------------------------------------------

/**
 * Whether a cell gets a leading `'`: it would run as a formula, or it is text that already starts
 * with `'` before such a cell (so `unguard` can always take exactly one `'` off).
 */
const needsGuard = (cell: string): boolean =>
  FORMULA_START.test(cell) || (cell.startsWith("'") && needsGuard(cell.slice(1)))

/** Keeps a spreadsheet from running a cell as a formula; `unguard` takes the mark off again. */
export const guard = (cell: string): string => (needsGuard(cell) ? `'${cell}` : cell)
export const unguard = (cell: string): string =>
  cell.startsWith("'") && needsGuard(cell.slice(1)) ? cell.slice(1) : cell

const quote = (cell: string): string =>
  /[",\r\n;]/u.test(cell) || cell !== cell.trim() ? `"${cell.replaceAll('"', '""')}"` : cell

/** Several values in one cell: joined with `|`, a `|` or `\` inside a value escaped with `\`. */
export const joinList = (items: string[]): string =>
  items.map((s) => s.replaceAll('\\', '\\\\').replaceAll('|', '\\|')).join('|')

export function splitList(cell: string): string[] {
  const out: string[] = []
  let cur = ''
  for (let i = 0; i < cell.length; i++) {
    const ch = cell[i]
    if (ch === '\\' && i + 1 < cell.length) cur += cell[++i]
    else if (ch === '|') {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

// ---- writing -------------------------------------------------------------------------------------

export function writeCsv(rows: string[][]): string {
  return BOM + rows.map((r) => r.map((c) => quote(guard(c))).join(',')).join('\r\n') + '\r\n'
}

/** A set's cards as a CSV file: content only, never review state or ids. */
export function cardsToCsv(
  cards: Pick<DeckCard, 'text' | 'kind' | 'language' | 'meaning' | 'ipa' | 'note' | 'examples'>[],
): string {
  const rows = cards.map((c) => {
    const examples = c.examples ?? []
    // A list column is left empty when no example has that field, so plain sets stay readable.
    const list = (pick: (e: DeckExample) => string | null | undefined): string =>
      examples.some((e) => pick(e)) ? joinList(examples.map((e) => pick(e) ?? '')) : ''
    return [
      c.text,
      c.kind,
      c.language,
      c.meaning ?? '',
      c.ipa ?? '',
      c.note ?? '',
      joinList(examples.map((e) => e.text)),
      list((e) => e.translation),
      list((e) => e.note),
      list((e) => e.highlight),
    ]
  })
  return writeCsv([[...CSV_COLUMNS], ...rows])
}

/** Why a set's CSV could not be imported again, if it could not: the importer's limits. */
export function exportProblem(rows: number, csv: string): 'TOO_MANY_ROWS' | 'TOO_LARGE' | null {
  if (rows > CSV_MAX_ROWS) return 'TOO_MANY_ROWS'
  if (Buffer.byteLength(csv, 'utf8') > CSV_MAX_BYTES) return 'TOO_LARGE'
  return null
}

// ---- reading -------------------------------------------------------------------------------------

/** The separator a header row uses: a comma, or the semicolon Excel writes in many locales. */
function delimiterOf(text: string): ',' | ';' {
  let inQuotes = false
  let commas = 0
  let semis = 0
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break
    else if (!inQuotes && ch === ',') commas++
    else if (!inQuotes && ch === ';') semis++
  }
  return semis > commas ? ';' : ','
}

/** RFC 4180 rows; also takes LF line ends, a BOM and a semicolon separator. */
export function parseCsv(input: string): string[][] {
  const text = input.startsWith(BOM) ? input.slice(1) : input
  const sep = delimiterOf(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  let i = 0
  const endRow = () => {
    row.push(cell)
    rows.push(row)
    row = []
    cell = ''
  }
  while (i < text.length) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else inQuotes = false
      } else cell += ch
    } else if (ch === '"' && cell === '') inQuotes = true
    else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else cell += ch
    i++
  }
  if (cell !== '' || row.length) endRow()
  // Blank lines (a trailing newline, an empty row Excel kept) carry no card.
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

const LANGUAGE = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/iu

/** Word for a single word, phrase for more; the same rule as the card form. */
export const suggestKind = (text: string): DeckCardKind =>
  text.trim().split(/\s+/u).filter(Boolean).length > 1 ? 'phrase' : 'word'

const normalize = (s: string): string => s.trim().replace(/\s+/gu, ' ')

/**
 * Cards from a CSV file. Columns are found by header name in any order and case; only `text` is
 * needed. Rows that cannot be a card are skipped and listed; the file as a whole is refused only
 * when it has no cards to offer or is too big.
 */
export function csvToCards(input: string, defaultLanguage: string): CsvReadResult {
  if (Buffer.byteLength(input, 'utf8') > CSV_MAX_BYTES) throw new CsvError('TOO_LARGE')
  if (input.includes('\u0000')) throw new CsvError('NOT_TEXT')
  const [first, ...data] = parseCsv(input)
  if (!first) throw new CsvError('EMPTY')
  const header = first.map((h) => unguard(h).trim().toLowerCase().replace(/\s+/gu, '_'))
  const at = new Map<Column, number>()
  for (const col of CSV_COLUMNS) {
    const i = header.indexOf(col)
    if (i >= 0) at.set(col, i)
  }
  if (!at.has('text')) throw new CsvError('NO_TEXT_COLUMN')
  if (data.length === 0) throw new CsvError('EMPTY')
  if (data.length > CSV_MAX_ROWS) throw new CsvError('TOO_MANY_ROWS')

  const cards: CsvCard[] = []
  const skipped: CsvReadResult['skipped'] = []
  const seen = new Set<string>()
  let duplicates = 0
  data.forEach((cells, index) => {
    const row = index + 2
    const get = (col: Column): string => {
      const i = at.get(col)
      return i === undefined ? '' : unguard(cells[i] ?? '').trim()
    }
    const opt = (col: Column): string | null => get(col) || null
    const text = normalize(get('text'))
    if (!text) return skipped.push({ row, reason: 'NO_TEXT' })
    if (text.length > DECK_TEXT_MAX) return skipped.push({ row, reason: 'TEXT_TOO_LONG' })
    const kindCell = get('kind').toLowerCase()
    const kind = kindCell
      ? DeckCardKind.safeParse(kindCell)
      : { success: true, data: suggestKind(text) }
    if (!kind.success) return skipped.push({ row, reason: 'BAD_KIND' })
    const language = get('language') || defaultLanguage
    if (!LANGUAGE.test(language) || language.length > 20)
      return skipped.push({ row, reason: 'BAD_LANGUAGE' })
    const meaning = opt('meaning')
    const ipa = opt('ipa')
    const note = opt('note')
    const list = (col: Column): string[] =>
      get(col) ? splitList(get(col)).map((s) => s.trim()) : []
    const translations = list('example_translations')
    const notes = list('example_notes')
    const highlights = list('example_highlights')
    const examples: DeckExample[] = list('examples').flatMap((t, i) => {
      if (!t) return []
      const example: DeckExample = { text: t, translation: translations[i] || null, source: 'user' }
      if (notes[i]) example.note = notes[i]
      if (highlights[i]) example.highlight = highlights[i]
      return [example]
    })
    if (
      (meaning?.length ?? 0) > LIMITS.meaning ||
      (note?.length ?? 0) > LIMITS.note ||
      (ipa?.length ?? 0) > LIMITS.ipa ||
      examples.length > LIMITS.examples ||
      examples.some(
        (e) =>
          e.text.length > LIMITS.example ||
          (e.translation?.length ?? 0) > LIMITS.example ||
          (e.note?.length ?? 0) > LIMITS.exampleNote ||
          (e.highlight?.length ?? 0) > LIMITS.highlight,
      )
    )
      return skipped.push({ row, reason: 'TOO_LONG' })
    const key = `${kind.data}\u0000${language}\u0000${text.toLowerCase()}`
    if (seen.has(key)) {
      duplicates++
      return
    }
    seen.add(key)
    cards.push({ text, kind: kind.data, language, meaning, ipa, note, examples })
  })
  return { cards, skipped, duplicates }
}

/** A set name from a file name: no folder, no extension, no characters a set name should not have. */
export function setNameFromFile(fileName: string): string {
  const base = fileName.split(/[\\/]/u).pop() ?? ''
  const name = normalize(base.replace(/\.csv$/iu, '').replace(/\p{Cc}/gu, ' '))
  return name.slice(0, 100)
}

/** A file name for a set: characters no OS allows in a name replaced. */
export function fileNameForSet(name: string): string {
  const safe = normalize(name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')).replace(/^\.+/u, '')
  return `${safe || 'flashcards'}.csv`
}
