import type Database from 'better-sqlite3'
import {
  GRADE_Q,
  MATURE_DAYS,
  newCard,
  review,
  studyDay,
  type CardState,
} from '@engclaw/dictionary'
import {
  DeckExample,
  LearningExport,
  type DeckCard,
  type DeckCardKind,
  type DeckGameEntry,
  type DeckGrade,
  type DeckSet,
  type LearningExportFile,
  type LearningExportV1File,
} from '@engclaw/ipc-contract'
import { isNewBest, recordResult, type RunResult, type Stars } from '@engclaw/game'
import { z } from 'zod'

interface GameRow {
  card_id: number
  stars: number
  avg_score: number
  best_score: number
  attempts: number
  first_passed_at: number
  last_passed_at: number
}

const toGameEntry = (r: GameRow): DeckGameEntry => ({
  cardId: r.card_id,
  stars: r.stars as Stars,
  avgScore: r.avg_score,
  bestScore: r.best_score,
  attempts: r.attempts,
  firstPassedAt: r.first_passed_at,
  lastPassedAt: r.last_passed_at,
})

interface Row {
  id: number
  text: string
  kind: DeckCardKind
  language: string
  meaning: string | null
  note: string | null
  ipa: string | null
  examples: string
  ease: number
  interval: number
  repetitions: number
  lapses: number
  due: number
  added_at: number
  last_reviewed_at: number | null
}

interface SetRow {
  id: number
  name: string
  description: string
  source: 'manual' | 'ai'
  is_default: number
  created_at: number
  updated_at: number
}

export interface DeckLimits {
  newPerDay: number
  reviewsPerDay: number
}

/**
 * What to study. `setId` narrows to one set; `words` narrows to dictionary words (a root drill).
 * A drill (`drill`, or any `words`) ignores the daily limits.
 */
export interface DeckScope {
  setId?: number
  words?: string[]
  drill?: boolean
}

export interface DeckCounts {
  total: number
  dueToday: number
  newCards: number
  learning: number
  mature: number
  retention: number | null
  streak: number
  heatmap: { day: number; count: number }[]
  quizAccuracy: number | null
}

export interface NewCard {
  text: string
  kind: DeckCardKind
  language: string
  meaning?: string | null
  note?: string | null
  ipa?: string | null
  examples?: DeckExample[]
  /** The set to put it in; the default set when omitted. */
  setId?: number
}

export type CardPatch = Partial<
  Pick<DeckCard, 'text' | 'kind' | 'meaning' | 'note' | 'ipa' | 'examples'>
>

/** What removing a card from a set did. `last`: it is the card's only set, and nothing changed. */
export type RemoveFromSetResult = 'removed' | 'deleted' | 'last' | 'absent'

/** The default-set language of dictionary words added by word. */
const WORD_LANGUAGE = 'en'
const DEFAULT_SET_NAME = 'My words'
const HEATMAP_DAYS = 30

const Examples = z.array(DeckExample)
const parseExamples = (raw: string): DeckExample[] => {
  try {
    const parsed = Examples.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

const toSchedule = (r: Row) => ({
  ease: r.ease,
  interval: r.interval,
  repetitions: r.repetitions,
  lapses: r.lapses,
  due: r.due,
  addedAt: r.added_at,
  lastReviewedAt: r.last_reviewed_at,
})

const toCard = (r: Row, setIds: number[]): DeckCard => ({
  id: r.id,
  text: r.text,
  kind: r.kind,
  language: r.language,
  meaning: r.meaning,
  note: r.note,
  ipa: r.ipa,
  examples: parseExamples(r.examples),
  setIds,
  ...toSchedule(r),
})

/** Card text as stored: trimmed, inner runs of spaces collapsed, case kept (proper nouns). */
export const normalizeText = (s: string): string => s.trim().replace(/\s+/gu, ' ')

const clean = (s: string | null | undefined): string | null => {
  const t = s?.trim()
  return t ? t : null
}

/** Text compared without case, by the card's language rules where the runtime knows them. */
const fold = (text: string, language: string): string => {
  try {
    return text.toLocaleLowerCase(language)
  } catch {
    return text.toLowerCase()
  }
}

/** Card ids by kind, language and case-folded text: one lookup for a batch of many cards. */
type CardIndex = Map<string, number>
const indexKey = (text: string, kind: DeckCardKind, language: string): string =>
  `${kind}\u0000${language}\u0000${fold(text, language)}`

export class DeckError extends Error {}

/** Flashcard deck: sets of cards with SM-2 state per card plus the review and quiz history, in SQLite. */
export class DeckStore {
  constructor(
    private readonly db: Database.Database,
    private readonly now: () => number = Date.now,
    private readonly tzOffsetMin?: number,
  ) {}

  private today(): number {
    return studyDay(this.now(), this.tzOffsetMin)
  }

  private dayOf(ms: number): number {
    return studyDay(ms, this.tzOffsetMin)
  }

  // ---- sets ---------------------------------------------------------------------------------

  /** The default set's id, recreating the set if it is missing. */
  defaultSetId(): number {
    const row = this.db.prepare('SELECT id FROM deck_set WHERE is_default = 1').get() as
      { id: number } | undefined
    if (row) return row.id
    const at = this.now()
    return Number(
      this.db
        .prepare(
          'INSERT INTO deck_set (name, is_default, created_at, updated_at) VALUES (?, 1, ?, ?)',
        )
        .run(DEFAULT_SET_NAME, at, at).lastInsertRowid,
    )
  }

  private setRow(id: number): SetRow {
    const row = this.db.prepare('SELECT * FROM deck_set WHERE id = ?').get(id) as SetRow | undefined
    if (!row) throw new DeckError(`Set ${id} does not exist`)
    return row
  }

  private toSet(r: SetRow): DeckSet {
    const today = this.today()
    const counts = this.db
      .prepare(
        `SELECT COUNT(*) AS cards,
           COALESCE(SUM(c.last_reviewed_at IS NOT NULL AND c.due <= ?), 0) AS due,
           COALESCE(SUM(c.last_reviewed_at IS NULL), 0) AS fresh,
           COALESCE(SUM(c.last_reviewed_at IS NOT NULL AND c.interval >= ?), 0) AS mature
         FROM card_set cs JOIN card c ON c.id = cs.card_id WHERE cs.set_id = ?`,
      )
      .get(today, MATURE_DAYS, r.id) as {
      cards: number
      due: number
      fresh: number
      mature: number
    }
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      source: r.source,
      isDefault: r.is_default === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      ...counts,
    }
  }

  /** Every set, the default one first, then by creation. */
  sets(): DeckSet[] {
    this.defaultSetId()
    const rows = this.db
      .prepare('SELECT * FROM deck_set ORDER BY is_default DESC, created_at, id')
      .all() as SetRow[]
    return rows.map((r) => this.toSet(r))
  }

  set(id: number): DeckSet {
    return this.toSet(this.setRow(id))
  }

  createSet(input: { name: string; description?: string; source?: 'manual' | 'ai' }): DeckSet {
    const name = input.name.trim()
    if (!name) throw new DeckError('A set needs a name')
    const at = this.now()
    const id = Number(
      this.db
        .prepare(
          `INSERT INTO deck_set (name, description, source, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(name, input.description?.trim() ?? '', input.source ?? 'manual', at, at)
        .lastInsertRowid,
    )
    return this.set(id)
  }

  /**
   * A new set and its cards in one go (ENGC-274): cards the deck has join it, with their history.
   * Nothing is saved if any card cannot be added.
   */
  createSetWithCards(
    input: { name: string; description?: string; source?: 'manual' | 'ai' },
    cards: Omit<NewCard, 'setId'>[],
  ): { set: DeckSet; created: number; linked: number } {
    return this.db.transaction(() => {
      const { id } = this.createSet(input)
      const index = this.cardIndex()
      let created = 0
      for (const card of cards) if (this.placeCard({ ...card, setId: id }, index).created) created++
      return { set: this.set(id), created, linked: cards.length - created }
    })()
  }

  /** `name`, or "name (2)", "name (3)"… when a set already has it (case ignored). */
  private uniqueSetName(name: string): string {
    const taken = new Set(
      (this.db.prepare('SELECT name FROM deck_set').all() as { name: string }[]).map((r) =>
        r.name.toLowerCase(),
      ),
    )
    const base = name.trim()
    if (!taken.has(base.toLowerCase())) return base
    for (let n = 2; ; n++) {
      const candidate = `${base} (${n})`
      if (!taken.has(candidate.toLowerCase())) return candidate
    }
  }

  /** How many of these cards the deck does not have yet, and how many it has. */
  importPreview(cards: Pick<NewCard, 'text' | 'kind' | 'language'>[]): {
    fresh: number
    existing: number
  } {
    const index = this.cardIndex()
    const existing = cards.filter((c) =>
      this.findRow(normalizeText(c.text), c.kind, c.language, index),
    ).length
    return { fresh: cards.length - existing, existing }
  }

  /**
   * A shared set from a file (ENGC-279): always a new set, its name numbered if taken. Cards the
   * deck has join it with their own content and progress; only their empty fields are filled.
   */
  importSet(
    name: string,
    cards: Omit<NewCard, 'setId'>[],
  ): { set: DeckSet; created: number; linked: number } {
    return this.db.transaction(() =>
      this.createSetWithCards({ name: this.uniqueSetName(name), source: 'manual' }, cards),
    )()
  }

  renameSet(id: number, name: string, description?: string): DeckSet {
    const row = this.setRow(id)
    const trimmed = name.trim()
    if (!trimmed) throw new DeckError('A set needs a name')
    this.db
      .prepare('UPDATE deck_set SET name = ?, description = ?, updated_at = ? WHERE id = ?')
      .run(trimmed, description?.trim() ?? row.description, this.now(), id)
    return this.set(id)
  }

  /** Cards that are in this set and no other one. */
  orphansOf(setId: number): number {
    return (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM card_set cs WHERE cs.set_id = ?
             AND NOT EXISTS (SELECT 1 FROM card_set o WHERE o.card_id = cs.card_id AND o.set_id != ?)`,
        )
        .get(setId, setId) as { n: number }
    ).n
  }

  /**
   * Deletes a set. Cards that are also in another set are never deleted. Cards only in this set are
   * deleted when `deleteOrphans` is set, and otherwise move to the default set. The default set
   * cannot be deleted.
   */
  deleteSet(id: number, opts: { deleteOrphans: boolean }): { deleted: number; moved: number } {
    const row = this.setRow(id)
    if (row.is_default === 1) throw new DeckError('The default set cannot be deleted')
    const orphanIds = (
      this.db
        .prepare(
          `SELECT cs.card_id AS id FROM card_set cs WHERE cs.set_id = ?
             AND NOT EXISTS (SELECT 1 FROM card_set o WHERE o.card_id = cs.card_id AND o.set_id != ?)`,
        )
        .all(id, id) as { id: number }[]
    ).map((r) => r.id)
    const fallback = this.defaultSetId()
    this.db.transaction(() => {
      if (opts.deleteOrphans) for (const cardId of orphanIds) this.deleteCardRow(cardId)
      else {
        const move = this.db.prepare(
          'INSERT OR IGNORE INTO card_set (card_id, set_id, added_at) VALUES (?, ?, ?)',
        )
        for (const cardId of orphanIds) move.run(cardId, fallback, this.now())
      }
      this.db.prepare('DELETE FROM card_set WHERE set_id = ?').run(id)
      this.db.prepare('DELETE FROM set_game_progress WHERE set_id = ?').run(id)
      this.db.prepare('DELETE FROM deck_set WHERE id = ?').run(id)
    })()
    return opts.deleteOrphans
      ? { deleted: orphanIds.length, moved: 0 }
      : { deleted: 0, moved: orphanIds.length }
  }

  /** Puts cards in a set; cards already in it are left alone. Returns how many were added. */
  addToSet(cardIds: number[], setId: number): number {
    this.setRow(setId)
    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO card_set (card_id, set_id, added_at)
       SELECT id, ?, ? FROM card WHERE id = ?`,
    )
    let added = 0
    this.db.transaction(() => {
      for (const id of new Set(cardIds)) added += insert.run(setId, this.now(), id).changes
      if (added) this.touchSet(setId)
    })()
    return added
  }

  /**
   * Takes a card out of a set. When it is the card's last set nothing changes and `last` is
   * returned, unless `deleteIfLast` is set: then the card itself is deleted.
   */
  removeFromSet(
    cardId: number,
    setId: number,
    opts: { deleteIfLast?: boolean } = {},
  ): RemoveFromSetResult {
    const sets = this.setIdsOf(cardId)
    if (!sets.includes(setId)) return 'absent'
    if (sets.length === 1) {
      if (!opts.deleteIfLast) return 'last'
      this.deleteCard(cardId)
      return 'deleted'
    }
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM card_set WHERE card_id = ? AND set_id = ?').run(cardId, setId)
      this.forgetGame(setId, cardId)
      this.touchSet(setId)
    })()
    return 'removed'
  }

  /**
   * Moves cards to a set (SM-2 state is untouched). With `fromSetId` they leave that set only;
   * without it they leave every other set, so each ends up in `toSetId` alone. Returns how many
   * cards changed sets.
   */
  moveCards(cardIds: number[], fromSetId: number | undefined, toSetId: number): number {
    if (fromSetId !== undefined) this.setRow(fromSetId)
    this.setRow(toSetId)
    if (fromSetId === toSetId) return 0
    const remove = this.db.prepare('DELETE FROM card_set WHERE card_id = ? AND set_id = ?')
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO card_set (card_id, set_id, added_at) VALUES (?, ?, ?)',
    )
    let moved = 0
    const left = new Set<number>()
    this.db.transaction(() => {
      for (const id of new Set(cardIds)) {
        const sources = this.setIdsOf(id).filter((setId) =>
          fromSetId === undefined ? setId !== toSetId : setId === fromSetId,
        )
        if (!sources.length) continue
        for (const setId of sources) {
          remove.run(id, setId)
          this.forgetGame(setId, id)
          left.add(setId)
        }
        insert.run(id, toSetId, this.now())
        moved++
      }
      if (moved) for (const setId of [...left, toSetId]) this.touchSet(setId)
    })()
    return moved
  }

  // ---- the pronunciation game per set (ENGC-275) ----------------------------------------------

  private forgetGame(setId: number, cardId: number): void {
    this.db
      .prepare('DELETE FROM set_game_progress WHERE set_id = ? AND card_id = ?')
      .run(setId, cardId)
  }

  private gameEntry(setId: number, cardId: number): DeckGameEntry | null {
    const row = this.db
      .prepare('SELECT * FROM set_game_progress WHERE set_id = ? AND card_id = ?')
      .get(setId, cardId) as GameRow | undefined
    return row ? toGameEntry(row) : null
  }

  /** The best result of each card of a set that has been passed in its game. */
  gameProgress(setId: number): DeckGameEntry[] {
    return (
      this.db
        .prepare('SELECT * FROM set_game_progress WHERE set_id = ? ORDER BY card_id')
        .all(setId) as GameRow[]
    ).map(toGameEntry)
  }

  /** Stores a passed run of a card in a set's game, keeping the best stars and scores. */
  recordGame(
    setId: number,
    cardId: number,
    result: RunResult,
  ): { progress: DeckGameEntry; previous: DeckGameEntry | null; improved: boolean } {
    if (!this.setIdsOf(cardId).includes(setId)) throw new DeckError('The card is not in that set')
    return this.db.transaction(() => {
      const previous = this.gameEntry(setId, cardId)
      const next = recordResult(previous, result, this.now())
      this.db
        .prepare(
          `INSERT INTO set_game_progress (set_id, card_id, stars, avg_score, best_score, attempts,
             first_passed_at, last_passed_at)
           VALUES (@setId, @cardId, @stars, @avgScore, @bestScore, @attempts, @firstPassedAt,
             @lastPassedAt)
           ON CONFLICT(set_id, card_id) DO UPDATE SET stars = excluded.stars,
             avg_score = excluded.avg_score, best_score = excluded.best_score,
             attempts = excluded.attempts, last_passed_at = excluded.last_passed_at`,
        )
        .run({ setId, cardId, ...next })
      return {
        progress: { cardId, ...next },
        previous,
        improved: isNewBest(previous, result),
      }
    })()
  }

  private touchSet(id: number): void {
    this.db.prepare('UPDATE deck_set SET updated_at = ? WHERE id = ?').run(this.now(), id)
  }

  // ---- cards --------------------------------------------------------------------------------

  private setIdsOf(cardId: number): number[] {
    return (
      this.db
        .prepare('SELECT set_id FROM card_set WHERE card_id = ? ORDER BY set_id')
        .all(cardId) as { set_id: number }[]
    ).map((r) => r.set_id)
  }

  private memberships(): Map<number, number[]> {
    const map = new Map<number, number[]>()
    const rows = this.db.prepare('SELECT card_id, set_id FROM card_set ORDER BY set_id').all() as {
      card_id: number
      set_id: number
    }[]
    for (const r of rows) map.set(r.card_id, [...(map.get(r.card_id) ?? []), r.set_id])
    return map
  }

  private rows(scope: DeckScope = {}): Row[] {
    const rows =
      scope.setId === undefined
        ? (this.db.prepare('SELECT * FROM card ORDER BY added_at, id').all() as Row[])
        : (this.db
            .prepare(
              `SELECT c.* FROM card c JOIN card_set cs ON cs.card_id = c.id
               WHERE cs.set_id = ? ORDER BY c.added_at, c.id`,
            )
            .all(scope.setId) as Row[])
    if (!scope.words) return rows
    const words = new Set(scope.words)
    return rows.filter((r) => r.kind === 'word' && words.has(r.text))
  }

  cards(setId?: number): DeckCard[] {
    const sets = this.memberships()
    return this.rows({ setId }).map((r) => toCard(r, sets.get(r.id) ?? []))
  }

  card(id: number): DeckCard | null {
    const row = this.db.prepare('SELECT * FROM card WHERE id = ?').get(id) as Row | undefined
    return row ? toCard(row, this.setIdsOf(id)) : null
  }

  /** Every card in a lookup by case-folded text; the oldest card wins, as in `findRow`. */
  private cardIndex(): CardIndex {
    const index: CardIndex = new Map()
    const rows = this.db
      .prepare('SELECT id, text, kind, language FROM card ORDER BY id')
      .all() as Pick<Row, 'id' | 'text' | 'kind' | 'language'>[]
    for (const r of rows) {
      const key = indexKey(r.text, r.kind, r.language)
      if (!index.has(key)) index.set(key, r.id)
    }
    return index
  }

  /**
   * The card with this exact text, else one that differs only in case ("Break the ice"). With an
   * index (a batch of cards), the case-insensitive match is a lookup instead of a scan.
   */
  private findRow(
    text: string,
    kind: DeckCardKind,
    language: string,
    index?: CardIndex,
  ): Row | undefined {
    const exact = this.db
      .prepare('SELECT * FROM card WHERE text = ? AND kind = ? AND language = ?')
      .get(text, kind, language) as Row | undefined
    if (exact) return exact
    let id: number | undefined
    if (index) id = index.get(indexKey(text, kind, language))
    else {
      const folded = fold(text, language)
      const ids = this.db
        .prepare('SELECT id, text FROM card WHERE kind = ? AND language = ? ORDER BY id')
        .all(kind, language) as { id: number; text: string }[]
      id = ids.find((r) => fold(r.text, language) === folded)?.id
    }
    return id === undefined
      ? undefined
      : (this.db.prepare('SELECT * FROM card WHERE id = ?').get(id) as Row | undefined)
  }

  /** The card with this text (normalized, in any case), kind and language, if any. */
  findCard(text: string, kind: DeckCardKind, language: string): DeckCard | null {
    const row = this.findRow(normalizeText(text), kind, language)
    return row ? toCard(row, this.setIdsOf(row.id)) : null
  }

  /**
   * Adds a card to a set (the default one when no set is given). A card with the same text, kind
   * and language is reused: it joins the set, keeps its review state, and gains content it lacked.
   */
  addCard(input: NewCard): { card: DeckCard; created: boolean } {
    const { card, created } = this.placeCard(input)
    return { card, created }
  }

  /** Adds a card to a set, creating it if needed; `joined` says whether it was not in that set yet. */
  private placeCard(
    input: NewCard,
    index?: CardIndex,
  ): { card: DeckCard; created: boolean; joined: boolean } {
    const text = normalizeText(input.text)
    if (!text) throw new DeckError('A card needs text')
    const setId = input.setId ?? this.defaultSetId()
    this.setRow(setId)
    let created = false
    let joined = false
    const id = this.db.transaction(() => {
      const existing = this.findRow(text, input.kind, input.language, index)
      let cardId: number
      if (existing) {
        cardId = existing.id
        this.db
          .prepare(
            `UPDATE card SET meaning = COALESCE(meaning, ?), note = COALESCE(note, ?),
               ipa = COALESCE(ipa, ?), examples = CASE WHEN examples = '[]' THEN ? ELSE examples END
             WHERE id = ?`,
          )
          .run(
            clean(input.meaning),
            clean(input.note),
            clean(input.ipa),
            JSON.stringify(input.examples ?? []),
            cardId,
          )
      } else {
        const fresh = newCard(this.today())
        cardId = Number(
          this.db
            .prepare(
              `INSERT INTO card (text, kind, language, meaning, note, ipa, examples,
                 ease, interval, repetitions, lapses, due, added_at, last_reviewed_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
            )
            .run(
              text,
              input.kind,
              input.language,
              clean(input.meaning),
              clean(input.note),
              clean(input.ipa),
              JSON.stringify(Examples.parse(input.examples ?? [])),
              fresh.ease,
              fresh.interval,
              fresh.repetitions,
              fresh.lapses,
              fresh.due,
              this.now(),
            ).lastInsertRowid,
        )
        created = true
        const key = indexKey(text, input.kind, input.language)
        if (index && !index.has(key)) index.set(key, cardId)
      }
      joined =
        this.db
          .prepare('INSERT OR IGNORE INTO card_set (card_id, set_id, added_at) VALUES (?, ?, ?)')
          .run(cardId, setId, this.now()).changes > 0
      this.touchSet(setId)
      return cardId
    })()
    return { card: this.card(id)!, created, joined }
  }

  /** Edits a card's content. Changing text or kind to one that already exists is refused. */
  updateCard(id: number, patch: CardPatch): DeckCard {
    const row = this.db.prepare('SELECT * FROM card WHERE id = ?').get(id) as Row | undefined
    if (!row) throw new DeckError(`Card ${id} is not in the deck`)
    const text = patch.text === undefined ? row.text : normalizeText(patch.text)
    if (!text) throw new DeckError('A card needs text')
    const kind = patch.kind ?? row.kind
    const clash = this.findRow(text, kind, row.language)
    if (clash && clash.id !== id) throw new DeckError(`"${text}" is already a ${kind} card`)
    const pick = <K extends 'meaning' | 'note' | 'ipa'>(k: K): string | null =>
      patch[k] === undefined ? row[k] : clean(patch[k])
    this.db
      .prepare(
        `UPDATE card SET text = ?, kind = ?, meaning = ?, note = ?, ipa = ?, examples = ?
         WHERE id = ?`,
      )
      .run(
        text,
        kind,
        pick('meaning'),
        pick('note'),
        pick('ipa'),
        patch.examples === undefined
          ? row.examples
          : JSON.stringify(Examples.parse(patch.examples)),
        id,
      )
    return this.card(id)!
  }

  private deleteCardRow(id: number): void {
    this.db.prepare('DELETE FROM set_game_progress WHERE card_id = ?').run(id)
    this.db.prepare('DELETE FROM card_set WHERE card_id = ?').run(id)
    this.db.prepare('DELETE FROM card WHERE id = ?').run(id)
  }

  /** Deletes a card from every set. Its review history stays for the stats. */
  deleteCard(id: number): boolean {
    let changed = false
    this.db.transaction(() => {
      changed = this.db.prepare('SELECT 1 FROM card WHERE id = ?').get(id) !== undefined
      this.deleteCardRow(id)
    })()
    return changed
  }

  // ---- dictionary words (English word cards) --------------------------------------------------

  /** Adds dictionary words to a set (the default one); words already in that set are skipped. */
  add(words: string[], setId?: number): { added: number; skipped: number } {
    const unique = [...new Set(words)]
    let added = 0
    this.db.transaction(() => {
      for (const text of unique)
        if (this.placeCard({ text, kind: 'word', language: WORD_LANGUAGE, setId }).joined) added++
    })()
    return { added, skipped: unique.length - added }
  }

  /** Deletes a dictionary word's card from every set. */
  remove(word: string): boolean {
    const row = this.findRow(word, 'word', WORD_LANGUAGE)
    return row ? this.deleteCard(row.id) : false
  }

  /** Which of the dictionary words are in the deck. */
  has(words: string[]): string[] {
    return words.filter((w) => this.findRow(w, 'word', WORD_LANGUAGE) !== undefined)
  }

  // ---- studying -----------------------------------------------------------------------------

  private dayRange(day: number): [number, number] {
    // Review timestamps are matched by study day, so scan a window around it and filter exactly.
    const ms = day * 86_400_000
    return [ms - 86_400_000 * 2, ms + 86_400_000 * 3]
  }

  /** Reviews on a study day across every set: the daily limits are one budget. */
  private reviewsOn(day: number, isNew: 0 | 1): number {
    const [from, to] = this.dayRange(day)
    const rows = this.db
      .prepare(
        'SELECT reviewed_at FROM review_log WHERE is_new = ? AND reviewed_at BETWEEN ? AND ?',
      )
      .all(isNew, from, to) as { reviewed_at: number }[]
    return rows.filter((r) => this.dayOf(r.reviewed_at) === day).length
  }

  private queue(scope: DeckScope): { due: Row[]; fresh: Row[] } {
    const today = this.today()
    const all = this.rows(scope)
    const due = all
      .filter((r) => r.last_reviewed_at !== null && r.due <= today)
      .sort((a, b) => a.due - b.due || a.added_at - b.added_at)
    const fresh = all.filter((r) => r.last_reviewed_at === null)
    return { due, fresh }
  }

  private static isDrill(scope: DeckScope): boolean {
    return scope.drill === true || scope.words !== undefined
  }

  remaining(limits: DeckLimits, scope: DeckScope = {}): { new: number; due: number } {
    const { due, fresh } = this.queue(scope)
    if (DeckStore.isDrill(scope)) return { new: fresh.length, due: due.length }
    const today = this.today()
    return {
      new: Math.min(fresh.length, Math.max(0, limits.newPerDay - this.reviewsOn(today, 1))),
      due: Math.min(due.length, Math.max(0, limits.reviewsPerDay - this.reviewsOn(today, 0))),
    }
  }

  /** The next card to study: due reviews first, then new cards, within limits. */
  next(limits: DeckLimits, scope: DeckScope = {}): DeckCard | null {
    const { due, fresh } = this.queue(scope)
    const left = this.remaining(limits, scope)
    const row = left.due > 0 && due[0] ? due[0] : left.new > 0 && fresh[0] ? fresh[0] : null
    return row ? toCard(row, this.setIdsOf(row.id)) : null
  }

  review(cardId: number, grade: DeckGrade): DeckCard {
    const row = this.db.prepare('SELECT * FROM card WHERE id = ?').get(cardId) as Row | undefined
    if (!row) throw new DeckError(`Card ${cardId} is not in the deck`)
    const at = this.now()
    const before: CardState = {
      ease: row.ease,
      interval: row.interval,
      repetitions: row.repetitions,
      lapses: row.lapses,
      due: row.due,
    }
    const after = review(before, grade, this.today())
    this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE card SET ease = @ease, interval = @interval, repetitions = @repetitions,
             lapses = @lapses, due = @due, last_reviewed_at = @at WHERE id = @id`,
        )
        .run({ ...after, at, id: cardId })
      this.db
        .prepare(
          `INSERT INTO review_log (word, card_id, reviewed_at, grade, prev_interval, is_new)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          row.text,
          cardId,
          at,
          GRADE_Q[grade],
          row.interval,
          row.last_reviewed_at === null ? 1 : 0,
        )
    })()
    return toCard({ ...row, ...after, last_reviewed_at: at }, this.setIdsOf(cardId))
  }

  recordQuiz(cardId: number, correct: boolean): void {
    const row = this.db.prepare('SELECT text FROM card WHERE id = ?').get(cardId) as
      { text: string } | undefined
    if (!row) return
    this.db
      .prepare('INSERT INTO quiz_log (word, card_id, answered_at, correct) VALUES (?, ?, ?, ?)')
      .run(row.text, cardId, this.now(), correct ? 1 : 0)
  }

  /** Stats for one set, or for the whole deck (every log, including cards deleted since). */
  stats(setId?: number): DeckCounts {
    const today = this.today()
    const cards = this.rows({ setId })
    const reviewed = cards.filter((r) => r.last_reviewed_at !== null)
    const inSet = 'card_id IN (SELECT card_id FROM card_set WHERE set_id = ?)'
    const logs = (
      setId === undefined
        ? this.db.prepare('SELECT reviewed_at, grade FROM review_log').all()
        : this.db.prepare(`SELECT reviewed_at, grade FROM review_log WHERE ${inSet}`).all(setId)
    ) as { reviewed_at: number; grade: number }[]
    const perDay = new Map<number, number>()
    for (const l of logs) {
      const d = this.dayOf(l.reviewed_at)
      perDay.set(d, (perDay.get(d) ?? 0) + 1)
    }
    // Today may still be empty without breaking a streak that ran up to yesterday.
    let streak = 0
    for (let d = perDay.has(today) ? today : today - 1; perDay.has(d); d--) streak++
    const quizSql = 'SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS ok FROM quiz_log'
    const quiz = (
      setId === undefined
        ? this.db.prepare(quizSql).get()
        : this.db.prepare(`${quizSql} WHERE ${inSet}`).get(setId)
    ) as { n: number; ok: number }
    return {
      total: cards.length,
      dueToday: cards.filter((r) => r.last_reviewed_at !== null && r.due <= today).length,
      newCards: cards.length - reviewed.length,
      learning: reviewed.filter((r) => r.interval < MATURE_DAYS).length,
      mature: reviewed.filter((r) => r.interval >= MATURE_DAYS).length,
      retention: logs.length
        ? logs.filter((l) => l.grade >= GRADE_Q.good).length / logs.length
        : null,
      streak,
      heatmap: Array.from({ length: HEATMAP_DAYS }, (_, i) => {
        const day = today - (HEATMAP_DAYS - 1) + i
        return { day, count: perDay.get(day) ?? 0 }
      }),
      quizAccuracy: quiz.n ? quiz.ok / quiz.n : null,
    }
  }

  /** Dictionary words whose card is mature. */
  matureWords(): Set<string> {
    return new Set(
      this.rows()
        .filter((r) => r.kind === 'word' && r.interval >= MATURE_DAYS)
        .map((r) => r.text),
    )
  }

  // ---- export / import ----------------------------------------------------------------------

  export(): LearningExportFile {
    const sets = this.sets()
    const memberships = this.memberships()
    const reviews = this.db
      .prepare(
        `SELECT COALESCE(c.text, r.word) AS text, COALESCE(c.kind, 'word') AS kind,
           COALESCE(c.language, '${WORD_LANGUAGE}') AS language,
           r.reviewed_at, r.grade, r.prev_interval, r.is_new
         FROM review_log r LEFT JOIN card c ON c.id = r.card_id ORDER BY r.reviewed_at, r.id`,
      )
      .all() as {
      text: string
      kind: DeckCardKind
      language: string
      reviewed_at: number
      grade: number
      prev_interval: number
      is_new: number
    }[]
    return {
      format: 'engclaw-learning',
      version: 2,
      exportedAt: this.now(),
      sets: sets.map((s) => ({
        key: s.id,
        name: s.name,
        description: s.description,
        source: s.source,
        isDefault: s.isDefault,
      })),
      cards: this.rows().map((r) => ({
        text: r.text,
        kind: r.kind,
        language: r.language,
        meaning: r.meaning,
        note: r.note,
        ipa: r.ipa,
        examples: parseExamples(r.examples),
        sets: memberships.get(r.id) ?? [],
        ...toSchedule(r),
      })),
      reviews: reviews.map((r) => ({
        text: r.text,
        kind: r.kind,
        language: r.language,
        reviewedAt: r.reviewed_at,
        grade: r.grade,
        prevInterval: r.prev_interval,
        isNew: r.is_new === 1,
      })),
    }
  }

  private static fromV1(file: LearningExportV1File): LearningExportFile {
    const key = 0
    return {
      format: 'engclaw-learning',
      version: 2,
      exportedAt: file.exportedAt,
      sets: [{ key, name: DEFAULT_SET_NAME, description: '', source: 'manual', isDefault: true }],
      cards: file.cards.map(({ word, ...schedule }) => ({
        text: word,
        kind: 'word' as const,
        language: WORD_LANGUAGE,
        meaning: null,
        note: null,
        ipa: null,
        examples: [],
        sets: [key],
        ...schedule,
      })),
      reviews: file.reviews.map(({ word, ...r }) => ({
        text: word,
        kind: 'word' as const,
        language: WORD_LANGUAGE,
        ...r,
      })),
    }
  }

  /**
   * Validates `raw` (a v1 or v2 export), then merges it atomically. Sets match by name (the
   * default set matches the default set); a v1 file goes into the default set. For a card in both,
   * the one reviewed more recently wins its schedule and content (ties keep the local card), and it
   * joins the file's sets as well. English dictionary words `known` rejects are skipped. Nothing is
   * ever deleted. Throws on a malformed or unknown-version file before touching the database.
   */
  import(
    raw: unknown,
    known: (word: string) => boolean,
  ): { imported: number; updated: number; skipped: number } {
    const parsed = LearningExport.parse(raw)
    const file = parsed.version === 1 ? DeckStore.fromV1(parsed) : parsed
    let imported = 0
    let updated = 0
    let skipped = 0
    const log = this.db.prepare(
      `INSERT OR IGNORE INTO review_log (word, card_id, reviewed_at, grade, prev_interval, is_new)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    const accepted = new Map<string, number>()
    const keyOf = (c: { text: string; kind: string; language: string }) =>
      `${c.kind}\u0000${c.language}\u0000${c.text}`
    this.db.transaction(() => {
      const setIds = new Map<number, number>()
      for (const s of file.sets) {
        if (s.isDefault) {
          setIds.set(s.key, this.defaultSetId())
          continue
        }
        const local = this.db
          .prepare('SELECT id FROM deck_set WHERE name = ? AND is_default = 0')
          .get(s.name) as { id: number } | undefined
        setIds.set(
          s.key,
          local?.id ??
            this.createSet({ name: s.name, description: s.description, source: s.source }).id,
        )
      }
      for (const card of file.cards) {
        if (card.kind === 'word' && card.language === WORD_LANGUAGE && !known(card.text)) {
          skipped++
          continue
        }
        const local = this.findRow(card.text, card.kind, card.language)
        const values = {
          meaning: card.meaning,
          note: card.note,
          ipa: card.ipa,
          examples: JSON.stringify(card.examples),
          ease: card.ease,
          interval: card.interval,
          repetitions: card.repetitions,
          lapses: card.lapses,
          due: card.due,
          lastReviewedAt: card.lastReviewedAt,
        }
        let id: number
        if (!local) {
          id = Number(
            this.db
              .prepare(
                `INSERT INTO card (text, kind, language, meaning, note, ipa, examples, ease, interval,
                   repetitions, lapses, due, added_at, last_reviewed_at)
                 VALUES (@text, @kind, @language, @meaning, @note, @ipa, @examples, @ease, @interval,
                   @repetitions, @lapses, @due, @addedAt, @lastReviewedAt)`,
              )
              .run({
                ...values,
                text: card.text,
                kind: card.kind,
                language: card.language,
                addedAt: card.addedAt,
              }).lastInsertRowid,
          )
          imported++
        } else {
          id = local.id
          if ((card.lastReviewedAt ?? -1) > (local.last_reviewed_at ?? -1)) {
            this.db
              .prepare(
                `UPDATE card SET meaning = COALESCE(@meaning, meaning), note = COALESCE(@note, note),
                   ipa = COALESCE(@ipa, ipa), examples = CASE WHEN @examples = '[]' THEN examples ELSE @examples END,
                   ease = @ease, interval = @interval, repetitions = @repetitions, lapses = @lapses,
                   due = @due, last_reviewed_at = @lastReviewedAt WHERE id = @id`,
              )
              .run({ ...values, id })
            updated++
          }
        }
        accepted.set(keyOf(card), id)
        const targets = card.sets.map((k) => setIds.get(k)).filter((s) => s !== undefined)
        if (!targets.length && !local) targets.push(this.defaultSetId())
        for (const setId of targets)
          this.db
            .prepare('INSERT OR IGNORE INTO card_set (card_id, set_id, added_at) VALUES (?, ?, ?)')
            .run(id, setId, card.addedAt)
      }
      for (const r of file.reviews) {
        const id = accepted.get(keyOf(r))
        if (id !== undefined)
          log.run(r.text, id, r.reviewedAt, r.grade, r.prevInterval, r.isNew ? 1 : 0)
      }
    })()
    return { imported, updated, skipped }
  }

  /** Deletes every card, set (but the empty default one) and log. */
  clear(): void {
    this.db.exec(`DELETE FROM card_set; DELETE FROM card; DELETE FROM review_log;
      DELETE FROM quiz_log; DELETE FROM set_game_progress; DELETE FROM deck_set WHERE is_default = 0;`)
  }
}
