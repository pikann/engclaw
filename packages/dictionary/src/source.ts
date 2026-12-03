/**
 * The one on-disk format for downloaded packs and imported dictionaries: a SQLite file that
 * describes itself in `meta`, holds each entry once, and finds it through `keys` (headword,
 * alternative and inflected forms, readings).
 */
import { englishBaseForms } from './inflect'
import type { SqlDb } from './search'

export const SOURCE_FORMAT_VERSION = 1
export const SOURCE_FILE_SUFFIX = '.dict.sqlite'
/** The resource that holds a dictionary's own (sanitised) style sheet. */
export const STYLE_RESOURCE = '@style.css'

export type SourceLanguage = 'en' | 'zh'
/** `senses` is structured (packs); `text` and `html` are an imported dictionary's own article. */
export type ContentFormat = 'senses' | 'text' | 'html'
export type SourceOrigin = 'pack' | 'imported'

export interface SourceMeta {
  name: string
  origin: SourceOrigin
  /** The language of the headwords: the learning language. */
  learningLanguage: SourceLanguage
  /** The language the entries are written in, as a BCP 47 tag. */
  targetLanguage: string
  source: string
  license: string
  attribution: string
  url: string
  version: string
  contentFormat: ContentFormat
}

export interface PackSense {
  pos: string
  definition: string
  example?: string
}

export interface SourceEntry {
  word: string
  /** Other spellings and inflected forms that lead to this entry. */
  forms?: string[]
  /** Pronunciations or romanisations: shown with the entry and searchable. */
  readings?: string[]
  /** Structured senses for a `senses` dictionary, otherwise the article itself. */
  content: PackSense[] | string
}

export interface SqlWriteDb extends SqlDb {
  exec(sql: string): unknown
}

const KEY_HEADWORD = 0
const KEY_FORM = 1
const KEY_READING = 2
export type MatchKind = 'headword' | 'form' | 'reading' | 'base'

export const SOURCE_SCHEMA_SQL = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE entries (
  id INTEGER PRIMARY KEY, word TEXT NOT NULL, readings TEXT, content TEXT NOT NULL
);
CREATE TABLE keys (
  norm TEXT NOT NULL,
  kind INTEGER NOT NULL,
  entry_id INTEGER NOT NULL REFERENCES entries (id),
  PRIMARY KEY (norm, kind, entry_id)
) WITHOUT ROWID;
CREATE TABLE resources (name TEXT PRIMARY KEY, data BLOB NOT NULL) WITHOUT ROWID;
`

/** The form words and queries are compared in. */
export function normalizeKey(text: string): string {
  return text.normalize('NFC').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Pinyin typed with tone marks, tone numbers, spaces or none of these. */
export function normalizeReading(text: string): string {
  return text
    .toLowerCase()
    .replace(/u:/g, 'v')
    .normalize('NFD')
    .replace(/u\u0308/g, 'v')
    .replace(/[\u0300-\u036f1-5\s'·]/g, '')
}

/** Writes a dictionary into an empty database inside one transaction; call `finish` to commit. */
export function createSourceWriter(db: SqlWriteDb, meta: SourceMeta) {
  db.exec(SOURCE_SCHEMA_SQL)
  db.exec('BEGIN')
  const insert = db.prepare('INSERT INTO entries (id, word, readings, content) VALUES (?, ?, ?, ?)')
  const key = db.prepare('INSERT OR IGNORE INTO keys (norm, kind, entry_id) VALUES (?, ?, ?)')
  const resource = db.prepare('INSERT OR IGNORE INTO resources (name, data) VALUES (?, ?)')
  let count = 0

  const addKey = (id: number, form: string, kind: number) => {
    const norm = kind === KEY_READING ? normalizeReading(form) : normalizeKey(form)
    if (norm) key.run(norm, kind, id)
  }
  const link = (id: number, form: string) => addKey(id, form, KEY_FORM)
  const targets = db.prepare('SELECT entry_id AS id FROM keys WHERE norm = ? AND kind < 2 LIMIT 4')

  return {
    /** Returns the entry's id, or null when it has no headword or no content. */
    add(entry: SourceEntry): number | null {
      const word = entry.word.trim()
      if (!normalizeKey(word) || entry.content.length === 0) return null
      const id = ++count
      const readings = entry.readings?.filter(Boolean) ?? []
      insert.run(
        id,
        word,
        readings.length ? JSON.stringify(readings) : null,
        typeof entry.content === 'string' ? entry.content : JSON.stringify(entry.content),
      )
      addKey(id, word, KEY_HEADWORD)
      for (const form of entry.forms ?? []) link(id, form)
      if (meta.learningLanguage === 'zh')
        for (const reading of readings) addKey(id, reading, KEY_READING)
      return id
    },
    /** Adds another way to reach an entry already written (synonym files, entry links). */
    addForm: link,
    /** Leads `form` to whatever `target` already finds; false while the target is unknown. */
    addLink(form: string, target: string): boolean {
      const found = targets.all(normalizeKey(target)) as { id: number }[]
      for (const { id } of found) link(id, form)
      return found.length > 0
    },
    /** A bundled picture, sound or style sheet; the first one stored under a name wins. */
    addResource(name: string, data: Uint8Array): void {
      resource.run(name, data)
    },
    finish(): number {
      const put = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)')
      put.run('formatVersion', String(SOURCE_FORMAT_VERSION))
      put.run('entries', String(count))
      for (const [name, value] of Object.entries(meta)) put.run(name, String(value))
      db.exec('COMMIT')
      return count
    },
  }
}

/** The description stored in a dictionary file; null when this is not one we can read. */
export function readSourceMeta(db: SqlDb): (SourceMeta & { entries: number }) | null {
  let rows: { key: string; value: string }[]
  try {
    rows = db.prepare('SELECT key, value FROM meta').all() as typeof rows
  } catch {
    return null
  }
  const m = new Map(rows.map((r) => [r.key, r.value]))
  if (Number(m.get('formatVersion')) !== SOURCE_FORMAT_VERSION) return null
  const text = (name: string) => m.get(name) ?? ''
  const origin = text('origin')
  const learningLanguage = text('learningLanguage')
  const contentFormat = text('contentFormat')
  if (origin !== 'pack' && origin !== 'imported') return null
  if (learningLanguage !== 'en' && learningLanguage !== 'zh') return null
  if (contentFormat !== 'senses' && contentFormat !== 'text' && contentFormat !== 'html')
    return null
  if (!text('name') || !text('targetLanguage')) return null
  return {
    name: text('name'),
    origin,
    learningLanguage,
    targetLanguage: text('targetLanguage'),
    source: text('source'),
    license: text('license'),
    attribution: text('attribution'),
    url: text('url'),
    version: text('version'),
    contentFormat,
    entries: Number(m.get('entries')) || 0,
  }
}

export interface SourceHit {
  entryId: number
  word: string
  readings: string[]
  content: string
  match: MatchKind
}

const MATCHES: MatchKind[] = ['headword', 'form', 'reading']

const statements = new WeakMap<SqlDb, Map<string, ReturnType<SqlDb['prepare']>>>()

/** Compiling a query costs more than running it on a key index, so each database keeps its own. */
function prepared(db: SqlDb, sql: string): ReturnType<SqlDb['prepare']> {
  let own = statements.get(db)
  if (!own) statements.set(db, (own = new Map()))
  let statement = own.get(sql)
  if (!statement) own.set(sql, (statement = db.prepare(sql)))
  return statement
}

function exact(db: SqlDb, norm: string, kinds: number[], limit: number): SourceHit[] {
  if (!norm) return []
  const rows = prepared(
    db,
    `SELECT e.id, e.word, e.readings, e.content, MIN(k.kind) AS kind
       FROM keys k JOIN entries e ON e.id = k.entry_id
       WHERE k.norm = ? AND k.kind IN (${kinds.map(() => '?').join(',')})
       GROUP BY e.id ORDER BY kind, e.id LIMIT ?`,
  ).all(norm, ...kinds, limit) as {
    id: number
    word: string
    readings: string | null
    content: string
    kind: number
  }[]
  return rows.map((r) => ({
    entryId: r.id,
    word: r.word,
    readings: r.readings ? (JSON.parse(r.readings) as string[]) : [],
    content: r.content,
    match: MATCHES[r.kind]!,
  }))
}

/**
 * The entries for a word: its headword or a stored form, else a Mandarin reading, else an English
 * base form guessed from the inflection.
 */
export function lookupSource(
  db: SqlDb,
  language: SourceLanguage,
  word: string,
  limit = 8,
): SourceHit[] {
  const norm = normalizeKey(word)
  const direct = exact(db, norm, [KEY_HEADWORD, KEY_FORM], limit)
  if (direct.length) return direct
  if (language === 'zh') return exact(db, normalizeReading(word), [KEY_READING], limit)
  for (const base of englishBaseForms(norm)) {
    const hits = exact(db, base, [KEY_HEADWORD], limit)
    if (hits.length) return hits.map((hit) => ({ ...hit, match: 'base' }))
  }
  return []
}

/** Headwords starting with the query, shortest first, through the key index alone. */
export function searchSource(
  db: SqlDb,
  language: SourceLanguage,
  query: string,
  limit = 20,
): { entryId: number; word: string }[] {
  const norms = [normalizeKey(query)]
  if (language === 'zh') norms.push(normalizeReading(query))
  const found = new Map<string, number>()
  const stmt = db.prepare(
    // A range scan over the primary key; ordering by key puts the exact word first.
    `SELECT e.id, e.word FROM keys k JOIN entries e ON e.id = k.entry_id
     WHERE k.norm >= ? AND k.norm < ? ORDER BY k.norm, k.kind LIMIT ?`,
  )
  for (const norm of new Set(norms)) {
    if (!norm) continue
    const rows = stmt.all(norm, `${norm}\u{10ffff}`, limit * 4) as { id: number; word: string }[]
    for (const row of rows) if (!found.has(row.word)) found.set(row.word, row.id)
  }
  return [...found].slice(0, limit).map(([word, entryId]) => ({ entryId, word }))
}

export function readResource(db: SqlDb, name: string): Uint8Array | null {
  const row = db.prepare('SELECT data FROM resources WHERE name = ?').get(name) as
    { data: Uint8Array } | undefined
  return row?.data ?? null
}
