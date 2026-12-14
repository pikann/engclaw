import { createHash } from 'node:crypto'
import type Database from 'better-sqlite3'
import { mergeProgress, type ChapterProgress, type Stars } from '@engclaw/game'

/**
 * How each synced table travels (ENGC-287): the JSON of a row on the wire, and how a pulled row is applied.
 * Rows name each other by sync key (`cardKey`, `setKey`), never by the integer ids of one database.
 * The kinds follow the design (ENGC-281, "Conflict policy"):
 *  - record: the later accepted change wins, as the server orders them;
 *  - log: rows are never edited, so a copy that is already there is kept;
 *  - progress: both sides are combined with `mergeProgress`, which is commutative and idempotent;
 *  - link: a set holds a card or does not.
 */
export type Kind = 'record' | 'log' | 'progress' | 'link'

/** What a pulled change did to this database. */
export type Applied =
  | 'put'
  | 'delete'
  | 'skipped'
  | 'merged'
  /** First sync only: this computer's copy is the better one and stays; it is sent to the cloud. */
  | 'kept'

export interface WireChange {
  table: string
  key: string
  deleted?: boolean
  data?: Record<string, unknown>
}

type Row = Record<string, unknown>
type Db = Database.Database

export interface TableSpec {
  name: string
  kind: Kind
  /** SQL for the local key of a row, as the journal triggers write it. */
  key: string
  /** Reads a row by its local key as JSON; null when it is not there. */
  read(db: Db, key: string): Row | null
  /** Applies a pulled row. `first` is the first pull after joining: nothing here is replaced by a worse copy. */
  put(db: Db, key: string, data: Row, first?: boolean): Applied
  /** Removes a row by its local key. */
  remove(db: Db, key: string): boolean
}

/**
 * The server keeps a key as `[A-Za-z0-9._:@+-]{1,128}`; a card is named by its text, which is anything. A key outside
 * that is replaced by its hash, the same on every device, and the row carries its real key in `data.key`.
 */
export const wireKey = (key: string): string =>
  /^[A-Za-z0-9._:@+-]{1,128}$/.test(key)
    ? key
    : `h:${createHash('sha256').update(key).digest('hex')}`

/** A row without the columns that are local to this database. */
const without = (row: Row, ...cols: string[]): Row =>
  Object.fromEntries(Object.entries(row).filter(([c]) => !cols.includes(c)))

const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const nstr = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const nnum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const idOf = (db: Db, table: 'card' | 'deck_set', key: unknown): number | null => {
  if (typeof key !== 'string') return null
  const r = db.prepare(`SELECT id FROM ${table} WHERE sync_id = ?`).get(key) as
    { id: number } | undefined
  return r?.id ?? null
}
const keyOf = (db: Db, table: 'card' | 'deck_set', id: unknown): string | null => {
  if (typeof id !== 'number') return null
  const r = db.prepare(`SELECT sync_id FROM ${table} WHERE id = ?`).get(id) as
    { sync_id: string } | undefined
  return r?.sync_id ?? null
}

const PROGRESS = [
  'stars',
  'avg_score',
  'best_score',
  'attempts',
  'first_passed_at',
  'last_passed_at',
] as const

const toProgress = (r: Row): ChapterProgress => ({
  stars: num(r['stars']) as Stars,
  avgScore: num(r['avg_score']),
  bestScore: num(r['best_score']),
  attempts: num(r['attempts']),
  firstPassedAt: num(r['first_passed_at']),
  lastPassedAt: num(r['last_passed_at']),
})

const progressCols = (p: ChapterProgress): Row => ({
  stars: p.stars,
  avg_score: p.avgScore,
  best_score: p.bestScore,
  attempts: p.attempts,
  first_passed_at: p.firstPassedAt,
  last_passed_at: p.lastPassedAt,
})

const sameProgress = (a: ChapterProgress, b: ChapterProgress): boolean =>
  a.stars === b.stars &&
  a.avgScore === b.avgScore &&
  a.bestScore === b.bestScore &&
  a.attempts === b.attempts &&
  a.firstPassedAt === b.firstPassedAt &&
  a.lastPassedAt === b.lastPassedAt

/** A progress table keyed by `keyCols`: the merge keeps the best of both and says whether it changed this side. */
function progressTable(
  name: string,
  key: string,
  keyCols: { col: string; wire: string; from: (db: Db, v: unknown) => unknown }[],
  locate: (db: Db, key: string) => Row | undefined,
  toWire: (db: Db, row: Row) => Row,
): TableSpec {
  return {
    name,
    kind: 'progress',
    key,
    read: (db, k) => {
      const row = locate(db, k)
      return row
        ? {
            ...toWire(db, row),
            ...Object.fromEntries(PROGRESS.map((c) => [c, row[c]])),
            key: k,
          }
        : null
    },
    put: (db, k, data) => {
      const keyValues = keyCols.map((c) => c.from(db, data[c.wire]))
      if (keyValues.some((v) => v === null || v === undefined)) return 'skipped'
      const incoming = toProgress(data)
      const cur = locate(db, k)
      const merged = cur ? mergeProgress(toProgress(cur), incoming) : incoming
      const cols = [...keyCols.map((c) => c.col), ...PROGRESS]
      const values = {
        ...Object.fromEntries(keyCols.map((c, i) => [c.col, keyValues[i]])),
        ...progressCols(merged),
      }
      db.prepare(
        `INSERT INTO ${name} (${cols.join(', ')}${name === 'set_game_progress' ? ', sync_id' : ''})
         VALUES (${cols.map((c) => '@' + c).join(', ')}${name === 'set_game_progress' ? ', @sync_id' : ''})
         ON CONFLICT(${keyCols.map((c) => c.col).join(', ')}) DO UPDATE SET ${PROGRESS.map((c) => `${c} = excluded.${c}`).join(', ')}${name === 'set_game_progress' ? ', sync_id = excluded.sync_id' : ''}`,
      ).run({ ...values, sync_id: k })
      return cur && sameProgress(toProgress(cur), merged) ? 'skipped' : 'merged'
    },
    remove: (db, k) => {
      const row = locate(db, k)
      if (!row) return false
      const where = keyCols.map((c) => `${c.col} = @${c.col}`).join(' AND ')
      db.prepare(`DELETE FROM ${name} WHERE ${where}`).run(row)
      return true
    },
  }
}

const CARD_COLUMNS = `text = @text, kind = @kind, language = @language, meaning = @meaning, note = @note, ipa = @ipa,
  examples = @examples, ease = @ease, interval = @interval, repetitions = @repetitions, lapses = @lapses, due = @due,
  added_at = @added_at, last_reviewed_at = @last_reviewed_at, sync_id = @sync_id`

const writeCard = (db: Db, id: number, key: string, fields: Row): void => {
  db.prepare(`UPDATE card SET ${CARD_COLUMNS} WHERE id = @id`).run({ ...fields, sync_id: key, id })
}

const journal = (db: Db, table: string, key: string, op: 'put' | 'delete'): void => {
  db.prepare(
    `INSERT INTO sync_journal (tbl, key, op, at)
     VALUES (?, ?, ?, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))`,
  ).run(table, key, op)
}

/** Folds a card into another one that is the same word: its sets, progress and history move over; it is deleted. */
function foldCard(db: Db, fromId: number, fromKey: string, intoId: number, intoKey: string): void {
  db.prepare(
    `INSERT OR IGNORE INTO card_set (card_id, set_id, added_at, sync_id)
     SELECT ?, l.set_id, l.added_at, (SELECT sync_id FROM deck_set WHERE id = l.set_id) || ':' || ?
     FROM card_set l WHERE l.card_id = ?`,
  ).run(intoId, intoKey, fromId)
  db.prepare(
    `INSERT OR IGNORE INTO set_game_progress (set_id, card_id, stars, avg_score, best_score, attempts, first_passed_at,
       last_passed_at, sync_id)
     SELECT p.set_id, ?, p.stars, p.avg_score, p.best_score, p.attempts, p.first_passed_at, p.last_passed_at,
       (SELECT sync_id FROM deck_set WHERE id = p.set_id) || ':' || ?
     FROM set_game_progress p WHERE p.card_id = ?`,
  ).run(intoId, intoKey, fromId)
  for (const table of ['card_set', 'set_game_progress']) {
    const keys = db.prepare(`SELECT sync_id FROM ${table} WHERE card_id = ?`).all(intoId) as {
      sync_id: string
    }[]
    for (const { sync_id } of keys) journal(db, table, sync_id, 'put')
    db.prepare(`DELETE FROM ${table} WHERE card_id = ?`).run(fromId)
  }
  for (const table of ['review_log', 'quiz_log']) {
    db.prepare(`UPDATE OR IGNORE ${table} SET card_id = ? WHERE card_id = ?`).run(intoId, fromId)
    db.prepare(`UPDATE ${table} SET card_id = NULL WHERE card_id = ?`).run(fromId)
  }
  db.prepare('DELETE FROM card WHERE id = ?').run(fromId)
  // The other computers hold this card under its old id: tell them it is gone.
  journal(db, 'card', fromKey, 'delete')
}

export const TABLES: TableSpec[] = [
  {
    name: 'card',
    kind: 'record',
    key: 'sync_id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM card WHERE sync_id = ?').get(k) as Row | undefined
      if (!r) return null
      return { ...without(r, 'id', 'sync_id'), key: k }
    },
    put: (db, k, d, first) => {
      const fields = {
        text: str(d['text']),
        kind: str(d['kind'], 'word'),
        language: str(d['language'], 'en'),
        meaning: nstr(d['meaning']),
        note: nstr(d['note']),
        ipa: nstr(d['ipa']),
        examples: str(d['examples'], '[]'),
        ease: num(d['ease'], 2.5),
        interval: num(d['interval']),
        repetitions: num(d['repetitions']),
        lapses: num(d['lapses']),
        due: num(d['due']),
        added_at: num(d['added_at']),
        last_reviewed_at: nnum(d['last_reviewed_at']),
      }
      if (!fields.text) return 'skipped'
      const same = db.prepare('SELECT id FROM card WHERE sync_id = ?').get(k) as
        { id: number } | undefined
      // Another row that holds the same word here: the exact text first, then the same text in another case (the
      // deck treats those as one card). `lower` is ASCII only, like the index `card_fold` that serves it.
      const other = db
        .prepare(
          `SELECT id, sync_id FROM card WHERE kind = ? AND language = ? AND lower(text) = lower(?) AND id IS NOT ?
           ORDER BY (text = ?) DESC LIMIT 1`,
        )
        .get(fields.kind, fields.language, fields.text, same?.id ?? -1, fields.text) as
        { id: number; sync_id: string } | undefined
      // A rename that lands on a word this computer holds under another id: the two become one card.
      if (same && other) {
        foldCard(db, other.id, other.sync_id, same.id, k)
        writeCard(db, same.id, k, fields)
        return 'merged'
      }
      const target = same ?? other
      if (!target) {
        db.prepare(
          `INSERT INTO card (text, kind, language, meaning, note, ipa, examples, ease, interval, repetitions, lapses,
             due, added_at, last_reviewed_at, sync_id)
           VALUES (@text, @kind, @language, @meaning, @note, @ipa, @examples, @ease, @interval, @repetitions, @lapses,
             @due, @added_at, @last_reviewed_at, @sync_id)`,
        ).run({ ...fields, sync_id: k })
        return 'put'
      }
      if (!first) {
        writeCard(db, target.id, k, fields)
        return 'put'
      }
      // First sync, the same word on both: the one reviewed more is kept, whichever side it is on, and what only
      // the other copy has written (meaning, note, ipa, examples) is added to it, so nothing authored is lost.
      const local = db.prepare('SELECT * FROM card WHERE id = ?').get(target.id) as Row & {
        repetitions: number
        last_reviewed_at: number | null
      }
      const localBetter =
        local.repetitions !== fields.repetitions
          ? local.repetitions > fields.repetitions
          : (local.last_reviewed_at ?? 0) > (fields.last_reviewed_at ?? 0)
      const fill = (mine: unknown, theirs: unknown, empty: unknown = null): unknown =>
        mine !== null && mine !== undefined && mine !== '' && mine !== empty ? mine : theirs
      const winner = localBetter ? local : fields
      const loser = localBetter ? fields : local
      const combined = {
        ...(localBetter ? without(local, 'id', 'sync_id') : fields),
        meaning: fill(winner['meaning'], loser['meaning']),
        note: fill(winner['note'], loser['note']),
        ipa: fill(winner['ipa'], loser['ipa']),
        examples: fill(winner['examples'], loser['examples'], '[]') ?? '[]',
      } as typeof fields
      writeCard(db, target.id, k, combined)
      const changed = (['meaning', 'note', 'ipa', 'examples'] as const).some(
        (c) => combined[c] !== fields[c],
      )
      return localBetter ? 'kept' : changed ? 'merged' : 'put'
    },
    remove: (db, k) => {
      const id = idOf(db, 'card', k)
      if (id === null) return false
      db.prepare('DELETE FROM set_game_progress WHERE card_id = ?').run(id)
      db.prepare('DELETE FROM card_set WHERE card_id = ?').run(id)
      db.prepare('UPDATE review_log SET card_id = NULL WHERE card_id = ?').run(id)
      db.prepare('UPDATE quiz_log SET card_id = NULL WHERE card_id = ?').run(id)
      db.prepare('DELETE FROM card WHERE id = ?').run(id)
      return true
    },
  },
  {
    name: 'deck_set',
    kind: 'record',
    key: 'sync_id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM deck_set WHERE sync_id = ?').get(k) as Row | undefined
      if (!r) return null
      return { ...without(r, 'id', 'sync_id'), key: k }
    },
    put: (db, k, d, first) => {
      const fields = {
        name: str(d['name']),
        description: str(d['description']),
        source: d['source'] === 'ai' ? 'ai' : 'manual',
        is_default: k === 'default' ? 1 : 0,
        created_at: num(d['created_at']),
        updated_at: num(d['updated_at']),
      }
      if (!fields.name) return 'skipped'
      const cur = db.prepare('SELECT id FROM deck_set WHERE sync_id = ?').get(k) as
        { id: number } | undefined
      if (!cur && first && k !== 'default') {
        // The same name on both: one set. This computer's set takes the cloud's id, and its links with it.
        const same = db
          .prepare('SELECT id, description FROM deck_set WHERE name = ? AND is_default = 0')
          .get(fields.name) as { id: number; description: string } | undefined
        if (same) {
          db.prepare('UPDATE deck_set SET sync_id = ?, description = ? WHERE id = ?').run(
            k,
            same.description || fields.description,
            same.id,
          )
          for (const table of ['card_set', 'set_game_progress']) {
            db.prepare(
              `UPDATE ${table} SET sync_id = ? || ':' || (SELECT sync_id FROM card WHERE id = ${table}.card_id)
               WHERE set_id = ?`,
            ).run(k, same.id)
            db.prepare(
              `INSERT INTO sync_journal (tbl, key, op, at)
               SELECT '${table}', sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
               FROM ${table} WHERE set_id = ?`,
            ).run(same.id)
          }
          return 'merged'
        }
      }
      if (cur) {
        db.prepare(
          `UPDATE deck_set SET name = @name, description = @description, source = @source, created_at = @created_at,
             updated_at = @updated_at WHERE id = @id`,
        ).run({ ...fields, id: cur.id })
      } else {
        db.prepare(
          `INSERT INTO deck_set (name, description, source, is_default, created_at, updated_at, sync_id)
           VALUES (@name, @description, @source, @is_default, @created_at, @updated_at, @sync_id)`,
        ).run({ ...fields, sync_id: k })
      }
      return 'put'
    },
    remove: (db, k) => {
      // The default set is the home of cards that belong to no other: it is never removed.
      const id = k === 'default' ? null : idOf(db, 'deck_set', k)
      if (id === null) return false
      db.prepare('DELETE FROM card_set WHERE set_id = ?').run(id)
      db.prepare('DELETE FROM set_game_progress WHERE set_id = ?').run(id)
      db.prepare('UPDATE attempts SET set_id = NULL WHERE set_id = ?').run(id)
      db.prepare('DELETE FROM deck_set WHERE id = ?').run(id)
      return true
    },
  },
  {
    name: 'card_set',
    kind: 'link',
    key: 'sync_id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM card_set WHERE sync_id = ?').get(k) as Row | undefined
      if (!r) return null
      return {
        cardKey: keyOf(db, 'card', r['card_id']),
        setKey: keyOf(db, 'deck_set', r['set_id']),
        added_at: r['added_at'],
        key: k,
      }
    },
    put: (db, k, d) => {
      const cardId = idOf(db, 'card', d['cardKey'])
      const setId = idOf(db, 'deck_set', d['setKey'])
      if (cardId === null || setId === null) return 'skipped'
      db.prepare(
        `INSERT INTO card_set (card_id, set_id, added_at, sync_id) VALUES (?, ?, ?, ?)
         ON CONFLICT(card_id, set_id) DO UPDATE SET sync_id = excluded.sync_id`,
      ).run(cardId, setId, num(d['added_at']), k)
      return 'put'
    },
    remove: (db, k) => db.prepare('DELETE FROM card_set WHERE sync_id = ?').run(k).changes > 0,
  },
  {
    name: 'review_log',
    kind: 'log',
    key: 'sync_id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM review_log WHERE sync_id = ?').get(k) as Row | undefined
      if (!r) return null
      return {
        word: r['word'],
        cardKey: keyOf(db, 'card', r['card_id']),
        reviewed_at: r['reviewed_at'],
        grade: r['grade'],
        prev_interval: r['prev_interval'],
        is_new: r['is_new'],
        key: k,
      }
    },
    put: (db, k, d) => {
      const res = db
        .prepare(
          `INSERT OR IGNORE INTO review_log (word, card_id, reviewed_at, grade, prev_interval, is_new, sync_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          str(d['word']),
          idOf(db, 'card', d['cardKey']),
          num(d['reviewed_at']),
          num(d['grade'], 3),
          num(d['prev_interval']),
          num(d['is_new']),
          k,
        )
      return res.changes > 0 ? 'put' : 'skipped'
    },
    remove: (db, k) => db.prepare('DELETE FROM review_log WHERE sync_id = ?').run(k).changes > 0,
  },
  {
    name: 'quiz_log',
    kind: 'log',
    key: 'sync_id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM quiz_log WHERE sync_id = ?').get(k) as Row | undefined
      if (!r) return null
      return {
        word: r['word'],
        answered_at: r['answered_at'],
        correct: r['correct'],
        cardKey: keyOf(db, 'card', r['card_id']),
        key: k,
      }
    },
    put: (db, k, d) =>
      db
        .prepare(
          'INSERT OR IGNORE INTO quiz_log (word, answered_at, correct, card_id, sync_id) VALUES (?, ?, ?, ?, ?)',
        )
        .run(
          str(d['word']),
          num(d['answered_at']),
          num(d['correct']),
          idOf(db, 'card', d['cardKey']),
          k,
        ).changes > 0
        ? 'put'
        : 'skipped',
    remove: (db, k) => db.prepare('DELETE FROM quiz_log WHERE sync_id = ?').run(k).changes > 0,
  },
  {
    name: 'attempts',
    kind: 'log',
    key: 'id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM attempts WHERE id = ?').get(k) as Row | undefined
      if (!r) return null
      // A recording that is in the cloud, or is on its way here, is still "has audio" to the others: this computer's
      // flag is 0 until the file arrives, and sending that would tell them there is none.
      const known = db
        .prepare(
          "SELECT 1 FROM sync_recording WHERE attempt_id = ? AND state IN ('remote', 'uploaded')",
        )
        .get(k)
      return {
        ...without(r, 'id', 'set_id'),
        has_audio: r['has_audio'] === 1 || known ? 1 : 0,
        setKey: keyOf(db, 'deck_set', r['set_id']),
        key: k,
      }
    },
    put: (db, k, d) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO attempts (id, created_at, mode, text, language, score, errors, has_audio, video_id,
             segment_index, voice, set_id) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        )
        .run(
          k,
          num(d['created_at']),
          str(d['mode'], 'sentence'),
          str(d['text']),
          str(d['language'], 'en'),
          num(d['score']),
          str(d['errors'], '[]'),
          nstr(d['video_id']),
          nnum(d['segment_index']),
          nstr(d['voice']),
          idOf(db, 'deck_set', d['setKey']),
        ).changes > 0
        ? 'put'
        : 'skipped',
    remove: (db, k) => db.prepare('DELETE FROM attempts WHERE id = ?').run(k).changes > 0,
  },
  progressTable(
    'game_progress',
    'CAST(chapter_order AS TEXT)',
    [{ col: 'chapter_order', wire: 'chapter_order', from: (_d, v) => nnum(v) }],
    (db, k) =>
      db.prepare('SELECT * FROM game_progress WHERE chapter_order = ?').get(Number(k)) as
        Row | undefined,
    (_db, r) => ({ chapter_order: r['chapter_order'] }),
  ),
  progressTable(
    'sound_progress',
    'sound_id',
    [{ col: 'sound_id', wire: 'sound_id', from: (_d, v) => nstr(v) }],
    (db, k) =>
      db.prepare('SELECT * FROM sound_progress WHERE sound_id = ?').get(k) as Row | undefined,
    (_db, r) => ({ sound_id: r['sound_id'] }),
  ),
  progressTable(
    'set_game_progress',
    'sync_id',
    [
      { col: 'set_id', wire: 'setKey', from: (db, v) => idOf(db, 'deck_set', v) },
      { col: 'card_id', wire: 'cardKey', from: (db, v) => idOf(db, 'card', v) },
    ],
    (db, k) =>
      db.prepare('SELECT * FROM set_game_progress WHERE sync_id = ?').get(k) as Row | undefined,
    (db, r) => ({
      setKey: keyOf(db, 'deck_set', r['set_id']),
      cardKey: keyOf(db, 'card', r['card_id']),
    }),
  ),
  {
    name: 'translation',
    kind: 'log',
    key: 'id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM translation WHERE id = ?').get(k) as Row | undefined
      if (!r) return null
      return { ...without(r, 'id'), key: k }
    },
    put: (db, k, d) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO translation (id, created_at, text, context, source, target, result, kind)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          k,
          num(d['created_at']),
          str(d['text']),
          str(d['context']),
          str(d['source']),
          str(d['target']),
          str(d['result']),
          str(d['kind'], 'sentence'),
        ).changes > 0
        ? 'put'
        : 'skipped',
    remove: (db, k) => db.prepare('DELETE FROM translation WHERE id = ?').run(k).changes > 0,
  },
  {
    name: 'writing',
    kind: 'record',
    key: 'id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM writing WHERE id = ?').get(k) as Row | undefined
      if (!r) return null
      return { ...without(r, 'id'), key: k }
    },
    put: (db, k, d, first) => {
      // Joining: a piece worked on here since the cloud's copy is the later word, and is sent up.
      const mine = db.prepare('SELECT updated_at FROM writing WHERE id = ?').get(k) as
        Row | undefined
      if (first && mine && num(mine['updated_at']) > num(d['updated_at'])) return 'kept'
      db.prepare(
        `INSERT INTO writing (id, type, question, figure, draft, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET type = excluded.type, question = excluded.question,
           figure = excluded.figure, draft = excluded.draft, updated_at = excluded.updated_at`,
      ).run(
        k,
        str(d['type'], 'free'),
        str(d['question']),
        str(d['figure']),
        str(d['draft']),
        num(d['created_at']),
        num(d['updated_at']),
      )
      return 'put'
    },
    remove: (db, k) => {
      db.prepare('DELETE FROM writing_attempt WHERE writing_id = ?').run(k)
      return db.prepare('DELETE FROM writing WHERE id = ?').run(k).changes > 0
    },
  },
  {
    name: 'writing_attempt',
    // A record, not a log: the improved version is added to it later.
    kind: 'record',
    key: 'id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM writing_attempt WHERE id = ?').get(k) as Row | undefined
      if (!r) return null
      return { ...without(r, 'id'), key: k }
    },
    put: (db, k, d, first) => {
      // Stored even when its piece is not here yet: every change to a piece moves it behind its attempts
      // in the cloud, so it can arrive pages later. Nothing shows an attempt without its piece.
      const mine = db.prepare('SELECT rewrite FROM writing_attempt WHERE id = ?').get(k) as
        Row | undefined
      const rewrite = nstr(d['rewrite'])
      db.prepare(
        `INSERT INTO writing_attempt (id, writing_id, created_at, text, feedback, rewrite)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET rewrite = COALESCE(excluded.rewrite, writing_attempt.rewrite)`,
      ).run(
        k,
        str(d['writing_id']),
        num(d['created_at']),
        str(d['text']),
        str(d['feedback']),
        rewrite,
      )
      // Joining: an improved version only this computer has is still to be sent.
      return first && rewrite === null && typeof mine?.['rewrite'] === 'string' ? 'kept' : 'put'
    },
    remove: (db, k) => db.prepare('DELETE FROM writing_attempt WHERE id = ?').run(k).changes > 0,
  },
  {
    name: 'agent_conversation',
    kind: 'record',
    key: 'id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM agent_conversation WHERE id = ?').get(k) as
        Row | undefined
      if (!r) return null
      return { ...without(r, 'id'), key: k }
    },
    put: (db, k, d) => {
      db.prepare(
        `INSERT INTO agent_conversation (id, created_at, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at`,
      ).run(k, num(d['created_at']), num(d['updated_at']))
      return 'put'
    },
    remove: (db, k) => {
      db.prepare('DELETE FROM agent_message WHERE conversation_id = ?').run(k)
      return db.prepare('DELETE FROM agent_conversation WHERE id = ?').run(k).changes > 0
    },
  },
  {
    name: 'agent_message',
    kind: 'log',
    key: 'sync_id',
    read: (db, k) => {
      const r = db.prepare('SELECT * FROM agent_message WHERE sync_id = ?').get(k) as
        Row | undefined
      if (!r) return null
      return { ...without(r, 'id', 'sync_id'), key: k }
    },
    put: (db, k, d) => {
      const conversation = str(d['conversation_id'])
      // A message of a conversation that is not here (deleted since) has nowhere to go.
      if (!db.prepare('SELECT 1 FROM agent_conversation WHERE id = ?').get(conversation))
        return 'skipped'
      return db
        .prepare(
          `INSERT OR IGNORE INTO agent_message (conversation_id, role, text, created_at, cards, speech, sync_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          conversation,
          str(d['role'], 'user'),
          str(d['text']),
          num(d['created_at']),
          str(d['cards'], '[]'),
          nstr(d['speech']),
          k,
        ).changes > 0
        ? 'put'
        : 'skipped'
    },
    remove: (db, k) => db.prepare('DELETE FROM agent_message WHERE sync_id = ?').run(k).changes > 0,
  },
  {
    name: 'settings',
    kind: 'record',
    key: 'key',
    read: (db, k) => {
      const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k) as
        { value: string } | undefined
      return r ? { value: r.value, key: k } : null
    },
    put: (db, k, d) => {
      // Only the preferences that follow a person: a pulled change never writes a setting of this device.
      if (!SYNCED_SETTINGS.has(k) || typeof d['value'] !== 'string') return 'skipped'
      db.prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      ).run(k, d['value'])
      return 'put'
    },
    remove: (db, k) =>
      SYNCED_SETTINGS.has(k) && db.prepare('DELETE FROM settings WHERE key = ?').run(k).changes > 0,
  },
]

/** The settings the triggers journal (migrations.ts); a pulled setting outside it is ignored. */
export const SYNCED_SETTINGS: ReadonlySet<string> = new Set([
  'learningLanguage',
  'pronunciationGuideLanguage',
  'practiceVoice',
  'silenceAutoStop',
  'theme',
  'newCardsPerDay',
  'reviewsPerDay',
  'gamePassReviews',
  'wordImages',
  'captionsVisible',
  'pronunciationFeedback',
  'grammarFeedback',
  'saveTranslations',
])

export const TABLE_BY_NAME: ReadonlyMap<string, TableSpec> = new Map(TABLES.map((t) => [t.name, t]))

/** Parents before the rows that point at them, so one page of changes applies in one pass. */
export const APPLY_ORDER: ReadonlyMap<string, number> = new Map(
  [
    'card',
    'deck_set',
    'agent_conversation',
    'writing',
    'card_set',
    'review_log',
    'quiz_log',
    'attempts',
    'agent_message',
    'translation',
    'writing_attempt',
    'set_game_progress',
    'game_progress',
    'sound_progress',
    'settings',
  ].map((n, i) => [n, i]),
)

/**
 * Puts every row of every synced table in the journal, so that the next push sends all of it: the first sync of a
 * device, and a device whose cloud copy was reset.
 */
export function requeueAll(db: Db): void {
  const settings = [...SYNCED_SETTINGS].map((k) => `'${k}'`).join(', ')
  db.transaction(() => {
    for (const t of TABLES) {
      db.exec(
        `INSERT INTO sync_journal (tbl, key, op, at)
         SELECT '${t.name}', ${t.key}, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
         FROM ${t.name}${t.name === 'settings' ? ` WHERE key IN (${settings})` : ''}`,
      )
    }
  })()
}
