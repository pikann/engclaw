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
    expect(store.deck.export().cards).toMatchObject([{ word: 'water', interval: 6 }])
    expect(store.game.list()).toMatchObject([{ order: 3, stars: 2 }])
    expect(store.settings.get()).toMatchObject({ theme: 'dark', onboarding: null })
    // The dictionaries start with the built-in one alone, with nothing chosen yet.
    expect(store.settings.dictionaries('en')).toEqual({ order: [], disabled: [], defaultId: null })
    store.db.close()
  })
})
