import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openStore, type Store } from './index'
import { MIGRATIONS, migrate } from './migrations'

const result = (over = {}) => ({
  stars: 2 as const,
  avgScore: 80,
  bestScore: 90,
  attempts: 3,
  ...over,
})

describe('the change journal', () => {
  let dir: string
  let store: Store
  const path = () => join(dir, 'engclaw.db')
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'engclaw-sync-'))
    store = openStore(path())
  })
  afterEach(() => {
    store.db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  /** What was recorded since the last call, as "table:op" and the key where it is not a random id. */
  const journal = () => {
    const rows = store.db.prepare('SELECT tbl, key, op FROM sync_journal ORDER BY seq').all() as {
      tbl: string
      key: string
      op: string
    }[]
    store.db.exec('DELETE FROM sync_journal')
    return rows
  }
  const tables = () => [...new Set(journal().map((r) => `${r.tbl}:${r.op}`))].sort()
  const syncId = (table: string, id: number) =>
    (store.db.prepare(`SELECT sync_id FROM ${table} WHERE id = ?`).get(id) as { sync_id: string })
      .sync_id
  const track = () => store.sync.startTracking('lan', 1)

  it('records nothing for someone who never signs in', () => {
    store.history.save({ mode: 'sentence', text: 'Hi', language: 'en', score: 80, errors: [] })
    store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
    store.settings.update({ theme: 'dark' })
    expect(journal()).toEqual([])
    expect(store.sync.state()).toMatchObject({ tracking: false, accountId: null, pulledSeq: 0 })
    expect(store.sync.state().deviceId).toMatch(/^[0-9a-f]{32}$/)
  })

  it('gives every row an id of its own from the start, tracked or not', () => {
    const { card } = store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
    store.deck.review(card.id, 'good')
    store.deck.recordQuiz(card.id, true)
    const ids = [
      syncId('card', card.id),
      syncId('deck_set', store.deck.defaultSetId()),
      syncId('review_log', 1),
      syncId('quiz_log', 1),
    ]
    // A card and a review are named by what they are, so two computers agree; a quiz answer has no such name.
    expect(ids[0]).toBe('word:en:water')
    expect(ids[1]).toBe('default')
    expect(ids[2]).toBe(
      `word:en:water@${(store.db.prepare('SELECT reviewed_at FROM review_log').get() as { reviewed_at: number }).reviewed_at}`,
    )
    expect(ids[3]).toMatch(/^[0-9a-f]{32}$/)
    expect(new Set(ids).size).toBe(4)
    // A link is named by the two rows it joins, the same on every device.
    const link = store.db.prepare('SELECT sync_id FROM card_set').get() as { sync_id: string }
    expect(link.sync_id).toBe(`${ids[1]}:${ids[0]}`) // set:card
  })

  it('names the same card the same on two computers, and survives a rename that frees its text', () => {
    const other = openStore(':memory:')
    other.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
    store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
    const idOf = (s: typeof store) =>
      (s.db.prepare("SELECT sync_id FROM card WHERE text = 'water'").get() as { sync_id: string })
        .sync_id
    expect(idOf(store)).toBe(idOf(other))
    expect(
      (
        other.db.prepare('SELECT sync_id FROM deck_set WHERE is_default = 1').get() as {
          sync_id: string
        }
      ).sync_id,
    ).toBe('default')
    // Renaming keeps the id; adding the old text again must not collide with it.
    const card = store.deck.cards().find((c) => c.text === 'water')!
    store.deck.updateCard(card.id, { text: 'liquid' })
    store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
    const ids = (store.db.prepare('SELECT sync_id FROM card').all() as { sync_id: string }[]).map(
      (r) => r.sync_id,
    )
    expect(new Set(ids).size).toBe(2)
    other.db.close()
  })

  it('starts the cursor again when the cloud copy of the same account was reset', () => {
    store.sync.startTracking('acct', 1)
    store.sync.setCursor(40, 1)
    store.sync.startTracking('acct', 1)
    expect(store.sync.state().pulledSeq).toBe(40)
    store.sync.startTracking('acct', 2)
    expect(store.sync.state()).toMatchObject({ pulledSeq: 0, epoch: 2 })
  })

  describe('while tracking', () => {
    beforeEach(track)

    it('history: a saved attempt, and a removed one', () => {
      const saved = store.history.save({
        mode: 'sentence',
        text: 'Hi',
        language: 'en',
        score: 80,
        errors: [],
      })
      expect(journal()).toEqual([{ tbl: 'attempts', key: saved.id, op: 'put' }])
      store.history.remove(saved.id)
      expect(journal()).toEqual([{ tbl: 'attempts', key: saved.id, op: 'delete' }])
    })

    it('history: clearing deletes every attempt', () => {
      store.history.save({ mode: 'free', text: 'a', language: 'en', score: 1, errors: [] })
      store.history.save({ mode: 'free', text: 'b', language: 'en', score: 1, errors: [] })
      journal()
      store.history.clear()
      const rows = store.db.prepare('SELECT op FROM sync_journal').all()
      expect(rows).toHaveLength(2)
      expect(tables()).toEqual(['attempts:delete'])
    })

    it('flashcards: adding, editing, scheduling, quizzing and deleting a card', () => {
      const { card } = store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
      const id = syncId('card', card.id)
      const set = syncId('deck_set', store.deck.defaultSetId())
      // Adding a card to a set also touches the set.
      expect(journal()).toEqual([
        { tbl: 'card', key: id, op: 'put' },
        { tbl: 'card_set', key: `${set}:${id}`, op: 'put' },
        { tbl: 'deck_set', key: set, op: 'put' },
      ])
      store.deck.updateCard(card.id, { meaning: 'nước' })
      expect(journal()).toEqual([{ tbl: 'card', key: id, op: 'put' }])
      store.deck.review(card.id, 'good')
      expect(tables()).toEqual(['card:put', 'review_log:put'])
      store.deck.recordQuiz(card.id, false)
      expect(tables()).toEqual(['quiz_log:put'])
      store.deck.deleteCard(card.id)
      expect(journal()).toEqual([
        { tbl: 'card_set', key: `${set}:${id}`, op: 'delete' },
        { tbl: 'card', key: id, op: 'delete' },
      ])
    })

    it('flashcard sets: creating, renaming, adding, moving, removing and deleting', () => {
      const a = store.deck.createSet({ name: 'Travel' })
      const b = store.deck.createSet({ name: 'Work' })
      const setA = syncId('deck_set', a.id)
      const setB = syncId('deck_set', b.id)
      expect(journal().map((r) => r.tbl)).toEqual(['deck_set', 'deck_set'])
      store.deck.renameSet(a.id, 'Trips')
      expect(journal()).toEqual([{ tbl: 'deck_set', key: setA, op: 'put' }])
      const { card } = store.deck.addCard({
        text: 'ticket',
        kind: 'word',
        language: 'en',
        setId: a.id,
      })
      const id = syncId('card', card.id)
      journal()
      store.deck.moveCards([card.id], a.id, b.id)
      // The two sets are touched too.
      expect(journal()).toEqual([
        { tbl: 'card_set', key: `${setA}:${id}`, op: 'delete' },
        { tbl: 'card_set', key: `${setB}:${id}`, op: 'put' },
        { tbl: 'deck_set', key: setA, op: 'put' },
        { tbl: 'deck_set', key: setB, op: 'put' },
      ])
      store.deck.addToSet([card.id], a.id)
      store.deck.removeFromSet(card.id, a.id)
      expect(tables()).toEqual(['card_set:delete', 'card_set:put', 'deck_set:put'])
      store.deck.deleteSet(b.id, { deleteOrphans: false })
      const kinds = tables()
      expect(kinds).toContain('deck_set:delete')
      expect(kinds).toContain('card_set:delete')
    })

    it('flashcard sets: the pronunciation game of a set', () => {
      const { card } = store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
      journal()
      store.deck.recordGame(store.deck.defaultSetId(), card.id, result())
      const set = syncId('deck_set', store.deck.defaultSetId())
      expect(journal()).toEqual([
        { tbl: 'set_game_progress', key: `${set}:${syncId('card', card.id)}`, op: 'put' },
      ])
      store.deck.recordGame(store.deck.defaultSetId(), card.id, result({ stars: 3 }))
      expect(tables()).toEqual(['set_game_progress:put'])
    })

    it('importing flashcards is recorded like any other write', () => {
      const { card } = store.deck.addCard({ text: 'fire', kind: 'word', language: 'en' })
      store.deck.review(card.id, 'good')
      const file = store.deck.export()
      store.deck.clear()
      journal()
      store.deck.import(file, () => true)
      expect(tables()).toEqual(['card:put', 'card_set:put', 'review_log:put'])
    })

    it('clearing the flashcards deletes cards, links, logs and sets', () => {
      const { card } = store.deck.addCard({ text: 'fire', kind: 'word', language: 'en' })
      store.deck.review(card.id, 'good')
      store.deck.recordQuiz(card.id, true)
      store.deck.createSet({ name: 'Extra' })
      journal()
      store.deck.clear()
      expect(tables()).toEqual([
        'card:delete',
        'card_set:delete',
        'deck_set:delete',
        'quiz_log:delete',
        'review_log:delete',
      ])
    })

    it('pronunciation game and sounds: progress by chapter and by sound', () => {
      store.game.record(3, result())
      expect(journal()).toEqual([{ tbl: 'game_progress', key: '3', op: 'put' }])
      store.game.record(3, result({ stars: 3 }))
      expect(journal()).toEqual([{ tbl: 'game_progress', key: '3', op: 'put' }])
      store.sounds.record('iː', result())
      expect(journal()).toEqual([{ tbl: 'sound_progress', key: 'iː', op: 'put' }])
      store.game.merge([
        {
          order: 4,
          stars: 1,
          avgScore: 50,
          bestScore: 60,
          attempts: 1,
          firstPassedAt: 1,
          lastPassedAt: 2,
        },
      ])
      expect(journal()).toEqual([{ tbl: 'game_progress', key: '4', op: 'put' }])
    })

    it('converse: a conversation, its messages, and a finding added to one', () => {
      store.agent.create('c1', 1000)
      expect(journal()).toEqual([{ tbl: 'agent_conversation', key: 'c1', op: 'put' }])
      const m1 = store.agent.append('c1', 'user', 'Hello', 1001)
      const m2 = store.agent.append('c1', 'assistant', 'Hi!', 1002)
      expect(tables()).toEqual(['agent_conversation:put', 'agent_message:put'])
      store.agent.setFindings('c1', m1, [])
      expect(journal()).toEqual([{ tbl: 'agent_message', key: expect.any(String), op: 'put' }])
      void m2
    })

    it('translate: a saved translation, one removed, and the oldest trimmed away', () => {
      const entry = (text: string) => ({
        text,
        context: '',
        source: 'auto',
        target: 'vi',
        result: {
          ok: true as const,
          sourceLanguage: 'en',
          sameLanguage: false,
          result: {
            kind: 'options' as const,
            fallback: false,
            options: [{ label: 'a', text: 'b', note: '' }],
          },
        },
      })
      store.translations.add(entry('one'))
      const [saved] = store.translations.list()
      expect(journal()).toEqual([{ tbl: 'translation', key: saved!.id, op: 'put' }])
      store.translations.remove(saved!.id)
      expect(journal()).toEqual([{ tbl: 'translation', key: saved!.id, op: 'delete' }])
    })

    it('preferences: only those that follow a person', () => {
      store.settings.update({ theme: 'dark', newCardsPerDay: 10 })
      expect(journal()).toEqual([
        { tbl: 'settings', key: 'theme', op: 'put' },
        { tbl: 'settings', key: 'newCardsPerDay', op: 'put' },
      ])
      store.settings.update({ theme: 'light' })
      expect(journal()).toEqual([{ tbl: 'settings', key: 'theme', op: 'put' }])
      // Those of this computer are not recorded.
      store.settings.update({ llmSource: 'custom', checkForUpdates: false, onboarding: null })
      store.settings.setQuickAccess({} as never)
      store.settings.setPlacement('quickWindow', { x: 1 })
      store.settings.setDictionaries('en', { order: ['a'], disabled: [], defaultId: null })
      expect(journal()).toEqual([])
    })

    it('a pending list holds the last thing that happened to each row', () => {
      const saved = store.history.save({
        mode: 'free',
        text: 'a',
        language: 'en',
        score: 1,
        errors: [],
      })
      store.settings.update({ theme: 'dark' })
      store.history.remove(saved.id)
      store.settings.update({ theme: 'light' })
      expect(store.sync.pending(10).map((e) => `${e.table}:${e.key}:${e.op}`)).toEqual([
        `attempts:${saved.id}:delete`,
        'settings:theme:put',
      ])
      expect(store.sync.pendingCount()).toBe(2)
      const [first] = store.sync.pending(1)
      store.sync.markPushed(first!.seq)
      expect(store.sync.pending(10).map((e) => e.key)).toEqual(['theme'])
    })

    it('changes that come from the cloud are not recorded, and the mode is restored', () => {
      store.sync.quietly(() => {
        store.deck.addCard({ text: 'remote', kind: 'word', language: 'en' })
        store.settings.update({ theme: 'dark' })
      })
      expect(journal()).toEqual([])
      expect(store.sync.state().tracking).toBe(true)
      store.settings.update({ theme: 'light' })
      expect(tables()).toEqual(['settings:put'])
    })

    it('a failure inside a quiet change still restores recording', () => {
      expect(() =>
        store.sync.quietly(() => {
          throw new Error('boom')
        }),
      ).toThrow('boom')
      expect(store.sync.state().tracking).toBe(true)
    })
  })

  it('signing in records from then on, and signing out forgets the journal and the positions', () => {
    store.settings.update({ theme: 'dark' })
    expect(journal()).toEqual([])
    store.sync.startTracking('lan', 3)
    store.sync.setCursor(40, 3)
    store.settings.update({ theme: 'light' })
    expect(store.sync.state()).toMatchObject({
      tracking: true,
      accountId: 'lan',
      epoch: 3,
      pulledSeq: 40,
    })
    store.sync.stopTracking()
    expect(store.sync.state()).toMatchObject({
      tracking: false,
      accountId: null,
      epoch: null,
      pulledSeq: 0,
    })
    expect(store.sync.pendingCount()).toBe(0)
    store.settings.update({ theme: 'dark' })
    expect(journal()).toEqual([])
    // The data stays.
    expect(store.settings.get().theme).toBe('dark')
  })

  it('another account starts from nothing, the same account goes on', () => {
    store.sync.startTracking('lan', 1)
    store.sync.setCursor(7, 1)
    store.settings.update({ theme: 'dark' })
    store.sync.startTracking('lan', 1)
    expect(store.sync.state().pulledSeq).toBe(7)
    expect(store.sync.pendingCount()).toBe(1)
    store.sync.startTracking('minh', 1)
    expect(store.sync.state()).toMatchObject({ accountId: 'minh', pulledSeq: 0 })
    expect(store.sync.pendingCount()).toBe(0)
  })

  it('delete all data deletes this computer only: nothing to push, and the account is pulled again', () => {
    store.sync.startTracking('lan', 1)
    store.sync.setCursor(40, 1)
    store.history.save({ mode: 'free', text: 'a', language: 'en', score: 1, errors: [] })
    store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
    store.settings.update({ theme: 'dark' })
    expect(store.sync.pendingCount()).toBeGreaterThan(0)
    store.deleteAll()
    expect(store.sync.pendingCount()).toBe(0)
    expect(store.history.count()).toBe(0)
    expect(store.sync.state()).toMatchObject({ tracking: true, accountId: 'lan', pulledSeq: 0 })
    // Recording goes on after it.
    store.settings.update({ theme: 'light' })
    expect(store.sync.pendingCount()).toBe(1)
  })

  it('keeps the device id for good', () => {
    const id = store.sync.state().deviceId
    store.sync.startTracking('lan', 1)
    store.sync.stopTracking()
    store.deleteAll()
    store.db.close()
    store = openStore(path())
    expect(store.sync.state().deviceId).toBe(id)
  })
})

describe('upgrading a database that has data', () => {
  let dir: string
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'engclaw-sync-upgrade-'))))
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('upgrades cards that would name alike (a colon in a language) without failing', () => {
    const file = join(dir, 'engclaw.db')
    const old = new Database(file)
    migrate(
      old,
      MIGRATIONS.slice(
        0,
        MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE sync_journal')),
      ),
    )
    old.exec(`
      INSERT INTO card (text, kind, language, ease, interval, repetitions, lapses, due, added_at)
        VALUES ('foo', 'word', 'en:x', 2.5, 0, 0, 0, 1, 1), ('x:foo', 'word', 'en', 2.5, 0, 0, 0, 1, 1);
    `)
    old.close()
    const store = openStore(file)
    const ids = (store.db.prepare('SELECT sync_id FROM card').all() as { sync_id: string }[]).map(
      (r) => r.sync_id,
    )
    expect(new Set(ids).size).toBe(2)
    store.db.close()
  })

  it('gives every existing row an id, keeps the data, and starts with no journal', () => {
    const file = join(dir, 'engclaw.db')
    const old = new Database(file)
    migrate(
      old,
      MIGRATIONS.slice(
        0,
        MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE sync_journal')),
      ),
    )
    old.exec(`
      INSERT INTO attempts (id, created_at, mode, text, language, score, errors, has_audio)
        VALUES ('a1', 1000, 'sentence', 'Hello', 'en', 80, '[]', 0);
      INSERT INTO card (text, kind, language, ease, interval, repetitions, lapses, due, added_at)
        VALUES ('water', 'word', 'en', 2.5, 1, 1, 0, 5000, 1000), ('fire', 'word', 'en', 2.5, 0, 0, 0, 3000, 1100);
      INSERT INTO card_set (card_id, set_id, added_at) SELECT c.id, s.id, 1000 FROM card c, deck_set s WHERE s.is_default = 1;
      INSERT INTO review_log (word, card_id, reviewed_at, grade, prev_interval, is_new) VALUES ('water', 1, 1500, 4, 0, 1);
      INSERT INTO review_log (word, card_id, reviewed_at, grade, prev_interval, is_new) VALUES ('gone', NULL, 900, 4, 0, 1);
      INSERT INTO quiz_log (word, card_id, answered_at, correct) VALUES ('water', 1, 2000, 1);
      INSERT INTO set_game_progress VALUES (1, 1, 2, 70, 75, 4, 1000, 2000);
      INSERT INTO agent_conversation VALUES ('c1', 1, 2);
      INSERT INTO agent_message (conversation_id, role, text, created_at) VALUES ('c1', 'user', 'Hi', 1);
    `)
    const before = old.prepare('SELECT text, due FROM card ORDER BY id').all()
    old.close()

    const store = openStore(file)
    const ids = (table: string) =>
      (store.db.prepare(`SELECT sync_id FROM ${table}`).all() as { sync_id: string }[]).map(
        (r) => r.sync_id,
      )
    for (const table of [
      'card',
      'deck_set',
      'review_log',
      'quiz_log',
      'agent_message',
      'card_set',
      'set_game_progress',
    ]) {
      const found = ids(table)
      expect(found.length, table).toBeGreaterThan(0)
      expect(new Set(found).size, table).toBe(found.length)
      for (const id of found) expect(id, table).toBeTruthy()
    }
    expect(store.db.prepare('SELECT text, due FROM card ORDER BY id').all()).toEqual(before)
    expect(ids('review_log')).toHaveLength(2)
    const [setId, cardId] = [
      ids('deck_set')[0],
      (
        store.db.prepare("SELECT sync_id FROM card WHERE text = 'water'").get() as {
          sync_id: string
        }
      ).sync_id,
    ]
    expect(ids('card_set')).toContain(`${setId}:${cardId}`)
    expect(ids('set_game_progress')).toEqual([`${setId}:${cardId}`])
    expect(store.history.list(10, 0)).toMatchObject([{ id: 'a1' }])
    expect(store.sync.state()).toMatchObject({ tracking: false, pulledSeq: 0 })
    expect(store.db.prepare('SELECT COUNT(*) AS n FROM sync_journal').get()).toEqual({ n: 0 })
    store.db.close()
  })
})
