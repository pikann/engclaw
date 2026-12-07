import type { SqlDb } from './search'

export interface RootMasteryRow {
  rootId: number
  root: string
  meaning: string
  inDeck: number
  mature: number
  total: number
}

/**
 * The entry ids of a word, lowest first. `entries.word` has no index, so the full-text index on
 * `norm` narrows the search first (well under a millisecond, against about 5 ms for a scan of the
 * shipped dictionary); a word it does not find, or a database whose index is not filled, is
 * looked up by scanning.
 */
function entryIds(db: SqlDb, word: string): number[] {
  const tokens = word.toLowerCase().match(/[\p{L}\p{N}]+/gu)
  if (tokens) {
    try {
      const ids = (
        db
          .prepare(
            `SELECT e.id FROM entries_fts f JOIN entries e ON e.id = f.rowid
             WHERE entries_fts MATCH ? AND e.word = ? ORDER BY e.id`,
          )
          .all(`"${tokens.join(' ')}"`, word) as { id: number }[]
      ).map((r) => r.id)
      if (ids.length) return ids
    } catch {
      // No full-text index: scan below.
    }
  }
  return (
    db.prepare('SELECT id FROM entries WHERE word = ? ORDER BY id').all(word) as { id: number }[]
  ).map((r) => r.id)
}

export function findWordId(db: SqlDb, word: string): number | null {
  return entryIds(db, word)[0] ?? null
}

/** Distinct words built on a root, in alphabetical order. */
export function rootFamilyWords(db: SqlDb, rootId: number): string[] {
  return (
    db
      .prepare(
        `SELECT DISTINCT e.word FROM morphemes m JOIN entries e ON e.id = m.entry_id
         WHERE m.root_id = ? ORDER BY e.norm, e.word`,
      )
      .all(rootId) as { word: string }[]
  ).map((r) => r.word)
}

/** For every root that has a deck word: family size, deck words and how many are mature. */
export function rootMastery(
  db: SqlDb,
  deckWords: string[],
  matureWords: Set<string>,
): RootMasteryRow[] {
  const inDeck = new Set(deckWords)
  const rows = db
    .prepare(
      `SELECT r.id AS rootId, r.root, r.meaning, e.word
       FROM roots r JOIN morphemes m ON m.root_id = r.id JOIN entries e ON e.id = m.entry_id`,
    )
    .all() as { rootId: number; root: string; meaning: string; word: string }[]
  const byRoot = new Map<number, RootMasteryRow & { words: Set<string> }>()
  for (const r of rows) {
    const row = byRoot.get(r.rootId) ?? {
      rootId: r.rootId,
      root: r.root,
      meaning: r.meaning,
      inDeck: 0,
      mature: 0,
      total: 0,
      words: new Set<string>(),
    }
    byRoot.set(r.rootId, row)
    row.words.add(r.word)
  }
  const out: RootMasteryRow[] = []
  for (const { words, ...row } of byRoot.values()) {
    const deck = [...words].filter((w) => inDeck.has(w))
    if (deck.length === 0) continue
    out.push({
      ...row,
      total: words.size,
      inDeck: deck.length,
      mature: deck.filter((w) => matureWords.has(w)).length,
    })
  }
  return out.sort((a, b) => b.mature / b.total - a.mature / a.total || a.root.localeCompare(b.root))
}

/** Primary definition of a word (its first sense), or null when it has none. */
export function primaryDefinition(db: SqlDb, word: string): string | null {
  const sense = db.prepare(
    'SELECT definition FROM senses WHERE entry_id = ? ORDER BY ordinal LIMIT 1',
  )
  for (const id of entryIds(db, word)) {
    const row = sense.get(id) as { definition: string } | undefined
    if (row) return row.definition
  }
  return null
}

/**
 * Random primary definitions of other words, never equal to `exclude`, for multiple-choice
 * distractors. Jumps to random entry ids through the primary key instead of sorting the whole
 * dictionary by random(), which took about 150 ms a call; a small dictionary that runs out of
 * tries falls back to the full query.
 */
export function randomDefinitions(
  db: SqlDb,
  excludeWord: string,
  exclude: string,
  n: number,
): string[] {
  const range = db.prepare('SELECT MIN(id) AS lo, MAX(id) AS hi FROM entries').get() as {
    lo: number | null
    hi: number | null
  }
  const picked: string[] = []
  if (range.lo !== null && range.hi !== null) {
    const at = db.prepare(
      `SELECT s.definition, e.word FROM senses s JOIN entries e ON e.id = s.entry_id
       WHERE s.entry_id >= ? AND s.ordinal = 0 ORDER BY s.entry_id LIMIT 1`,
    )
    const seen = new Set([exclude])
    for (let tries = 0; picked.length < n && tries < n * 20; tries++) {
      const id = range.lo + Math.floor(Math.random() * (range.hi - range.lo + 1))
      const row = at.get(id) as { definition: string; word: string } | undefined
      if (!row || row.word === excludeWord || seen.has(row.definition)) continue
      seen.add(row.definition)
      picked.push(row.definition)
    }
  }
  if (picked.length >= n) return picked
  const placeholders = picked.map(() => '?').join(', ')
  const rest = db
    .prepare(
      `SELECT DISTINCT s.definition FROM senses s JOIN entries e ON e.id = s.entry_id
       WHERE s.ordinal = 0 AND e.word != ? AND s.definition != ?
       ${picked.length ? `AND s.definition NOT IN (${placeholders})` : ''}
       ORDER BY random() LIMIT ?`,
    )
    .all(excludeWord, exclude, ...picked, n - picked.length) as { definition: string }[]
  return [...picked, ...rest.map((r) => r.definition)]
}

export function firstPronunciation(db: SqlDb, word: string): string | null {
  const ipa = db.prepare(
    'SELECT ipa FROM pronunciations WHERE entry_id = ? ORDER BY ordinal LIMIT 1',
  )
  for (const id of entryIds(db, word)) {
    const row = ipa.get(id) as { ipa: string } | undefined
    if (row) return row.ipa
  }
  return null
}
