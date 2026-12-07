import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openStore } from './index'
import { MIGRATIONS, migrate } from './migrations'

/** How many migrations release v0.4.1 shipped; the list is append-only. */
const V041 = 14

describe('upgrading from v0.4.1', () => {
  let dir: string
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'engclaw-upgrade-'))))
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('keeps history, flashcards, game progress and preferences', () => {
    const path = join(dir, 'engclaw.db')
    const old = new Database(path)
    migrate(old, MIGRATIONS.slice(0, V041))
    old.exec(`
      INSERT INTO attempts (id, created_at, mode, text, language, score, errors, has_audio)
        VALUES ('a1', 1000, 'sentence', 'Hello there', 'en', 81.5, '[]', 0);
      INSERT INTO card VALUES ('water', 2.5, 6, 2, 0, 5000, 1000, 2000);
      INSERT INTO game_progress VALUES (3, 2, 70, 75, 4, 1000, 2000);
      INSERT INTO settings VALUES ('learningLanguage', '"en"'), ('theme', '"dark"');
    `)
    old.close()

    const store = openStore(path)
    expect(store.history.list(10, 0)).toMatchObject([{ id: 'a1', text: 'Hello there' }])
    expect(store.deck.export().cards).toMatchObject([{ text: 'water', interval: 6 }])
    expect(store.game.list()).toMatchObject([{ order: 3, stars: 2 }])
    expect(store.settings.get()).toMatchObject({ theme: 'dark', onboarding: null })
    // The dictionaries start with the built-in one alone, with nothing chosen yet.
    expect(store.settings.dictionaries('en')).toEqual({ order: [], disabled: [], defaultId: null })
    store.db.close()
  })

  it('moves the flashcard deck into the default set with its schedules and history', () => {
    const path = join(dir, 'engclaw.db')
    const old = new Database(path)
    // The last schema before flashcard sets (ENGC-269).
    migrate(
      old,
      MIGRATIONS.slice(
        0,
        MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE deck_set')),
      ),
    )
    old.exec(`
      INSERT INTO card VALUES ('water', 2.5, 6, 2, 0, 5000, 1000, 2000),
                              ('fire', 2.36, 1, 1, 1, 4000, 1100, 3000),
                              ('earth', 2.5, 0, 0, 0, 3000, 1200, NULL);
      INSERT INTO review_log (word, reviewed_at, grade, prev_interval, is_new)
        VALUES ('water', 1500, 4, 0, 1), ('water', 2000, 4, 1, 0), ('fire', 3000, 2, 1, 0),
               ('deleted', 900, 4, 0, 1);
      INSERT INTO quiz_log (word, answered_at, correct) VALUES ('water', 2100, 1), ('fire', 3100, 0);
    `)
    const before = {
      cards: old.prepare('SELECT * FROM card ORDER BY word').all(),
      reviews: old
        .prepare(
          'SELECT word, reviewed_at, grade, prev_interval, is_new FROM review_log ORDER BY id',
        )
        .all(),
      quizzes: old.prepare('SELECT word, answered_at, correct FROM quiz_log ORDER BY id').all(),
    }
    old.close()

    const store = openStore(path)
    const after = store.db
      .prepare(
        `SELECT text AS word, ease, interval, repetitions, lapses, due, added_at, last_reviewed_at
         FROM card ORDER BY text`,
      )
      .all()
    expect(after).toEqual(before.cards)
    expect(
      store.db
        .prepare(
          'SELECT word, reviewed_at, grade, prev_interval, is_new FROM review_log ORDER BY id',
        )
        .all(),
    ).toEqual(before.reviews)
    expect(
      store.db.prepare('SELECT word, answered_at, correct FROM quiz_log ORDER BY id').all(),
    ).toEqual(before.quizzes)
    // Logs are linked to their card; history of a card removed earlier stays unlinked.
    const ids = Object.fromEntries(store.deck.cards().map((c) => [c.text, c.id]))
    expect(store.db.prepare('SELECT word, card_id FROM review_log ORDER BY id').all()).toEqual([
      { word: 'water', card_id: ids.water },
      { word: 'water', card_id: ids.water },
      { word: 'fire', card_id: ids.fire },
      { word: 'deleted', card_id: null },
    ])
    expect(store.db.prepare('SELECT card_id FROM quiz_log ORDER BY id').all()).toEqual([
      { card_id: ids.water },
      { card_id: ids.fire },
    ])
    const [mine] = store.deck.sets()
    expect(store.deck.sets()).toHaveLength(1)
    expect(mine).toMatchObject({ name: 'My words', isDefault: true, cards: 3 })
    expect(
      store.deck
        .cards()
        .every((c) => c.kind === 'word' && c.language === 'en' && c.setIds[0] === mine!.id),
    ).toBe(true)
    expect(store.deck.stats()).toMatchObject({ total: 3, quizAccuracy: 0.5 })
    expect(store.deck.stats().retention).toBeCloseTo(3 / 4)
    store.db.close()
  })
})
