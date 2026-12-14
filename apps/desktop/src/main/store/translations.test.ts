import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TranslationHistoryItem, type TranslationHistoryEntry } from '@engclaw/ipc-contract'
import { openStore, type Store } from './index'
import { MIGRATIONS, migrate } from './migrations'
import { TRANSLATION_HISTORY_LIMIT } from './translations'
import Database from 'better-sqlite3'

const entry = (text: string, context = ''): TranslationHistoryEntry => ({
  text,
  context,
  source: 'auto',
  target: 'vi',
  result: {
    ok: true,
    sourceLanguage: 'en',
    sameLanguage: false,
    result: { kind: 'options', fallback: false, options: [{ label: 'a', text: 'b', note: '' }] },
  },
})

const KIND_MIGRATION = MIGRATIONS.findIndex((m) => m.includes('ADD COLUMN kind'))

describe('translation history', () => {
  let dir: string
  let store: Store
  const path = () => join(dir, 'engclaw.db')
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'engclaw-translations-'))
    store = openStore(path())
  })
  afterEach(() => {
    store.db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('keeps results across restarts, newest first', () => {
    store.translations.add(entry('one'))
    store.translations.add(entry('two', 'A social media post'))
    store.db.close()
    store = openStore(path())
    const items = store.translations.list()
    expect(items.map((i) => i.text)).toEqual(['two', 'one'])
    expect(TranslationHistoryItem.parse(items[0])).toEqual(items[0])
    expect(items[0]).toMatchObject({ context: 'A social media post', result: { ok: true } })
  })

  it('keeps one row for the same request, but one per context', () => {
    store.translations.add(entry('one'))
    store.translations.add(entry('two'))
    store.translations.add(entry('one'))
    store.translations.add(entry('one', 'A GitHub PR comment'))
    expect(store.translations.list().map((i) => [i.text, i.context])).toEqual([
      ['one', 'A GitHub PR comment'],
      ['one', ''],
      ['two', ''],
    ])
  })

  it('is capped', () => {
    for (let i = 0; i <= TRANSLATION_HISTORY_LIMIT; i++) store.translations.add(entry(`t${i}`))
    const items = store.translations.list()
    expect(items).toHaveLength(TRANSLATION_HISTORY_LIMIT)
    expect(items.at(-1)!.text).toBe('t1')
  })

  it('deletes one or all, and "delete all data" clears it', () => {
    store.translations.add(entry('one'))
    store.translations.add(entry('two'))
    store.translations.remove(store.translations.list()[0]!.id)
    expect(store.translations.list()).toHaveLength(1)
    store.translations.clear()
    expect(store.translations.list()).toEqual([])
    store.translations.add(entry('three'))
    store.deleteAll()
    expect(store.translations.list()).toEqual([])
  })

  it('keeps analyses next to translations of the same text', () => {
    const analysis: TranslationHistoryEntry = {
      kind: 'analysis',
      text: 'one',
      context: '',
      source: 'auto',
      target: 'vi',
      result: {
        ok: true,
        language: 'en',
        analysis: {
          overview: { meaning: 'một', register: '', tone: '', usage: '' },
          sentences: [{ text: 'one', start: 0, end: 3, translation: 'một' }],
          items: [],
          summary: '',
        },
      },
    }
    store.translations.add(entry('one'))
    store.translations.add(analysis)
    store.translations.add(analysis)
    expect(store.translations.list().map((i) => [i.kind, i.text])).toEqual([
      ['analysis', 'one'],
      ['translation', 'one'],
    ])
    expect(TranslationHistoryItem.parse(store.translations.list()[0])).toMatchObject({
      kind: 'analysis',
      result: { analysis: { overview: { meaning: 'một' } } },
    })
  })

  it('reads translations saved before analyses existed', () => {
    const old = join(dir, 'before-kind.db')
    const db = new Database(old)
    migrate(db, MIGRATIONS.slice(0, KIND_MIGRATION))
    db.prepare(
      'INSERT INTO translation (id, created_at, text, context, source, target, result) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run('x', 1, 'hi', '', 'auto', 'vi', JSON.stringify(entry('hi').result))
    db.close()
    const upgraded = openStore(old)
    expect(upgraded.translations.list()).toMatchObject([{ id: 'x', kind: 'translation' }])
    upgraded.db.close()
  })

  it('is added to an older database without losing data', () => {
    const old = join(dir, 'old.db')
    const db = new Database(old)
    migrate(db, MIGRATIONS.slice(0, -1))
    db.exec(`INSERT INTO settings VALUES ('theme', '"dark"')`)
    db.close()
    const upgraded = openStore(old)
    expect(upgraded.settings.get().theme).toBe('dark')
    expect(upgraded.translations.list()).toEqual([])
    upgraded.db.close()
  })
})
