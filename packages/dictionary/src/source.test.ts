import { createRequire } from 'node:module'
import { beforeAll, describe, expect, it } from 'vitest'
import { englishBaseForms } from './inflect'
import {
  createSourceWriter,
  lookupSource,
  readSourceMeta,
  searchSource,
  type SourceMeta,
  type SqlWriteDb,
} from './source'

const require = createRequire(new URL('../../../apps/desktop/package.json', import.meta.url))
const Database = require('better-sqlite3') as new (path: string) => SqlWriteDb

const meta: SourceMeta = {
  name: 'Test',
  origin: 'pack',
  learningLanguage: 'en',
  targetLanguage: 'fr',
  source: 'made for this test',
  license: 'CC0-1.0',
  attribution: 'Engclaw',
  url: '',
  version: '1',
  contentFormat: 'text',
}

let en: SqlWriteDb
let zh: SqlWriteDb

beforeAll(() => {
  en = new Database(':memory:')
  const writer = createSourceWriter(en, meta)
  writer.add({ word: 'run', content: 'courir', forms: ['ran'] })
  writer.add({ word: 'Running', content: 'la course' })
  writer.add({ word: 'rune', content: 'rune' })
  const box = writer.add({ word: 'box', content: 'boîte' })!
  writer.addForm(box, 'case')
  expect(writer.add({ word: ' ', content: 'x' })).toBeNull()
  expect(writer.add({ word: 'empty', content: '' })).toBeNull()
  writer.finish()

  zh = new Database(':memory:')
  const chinese = createSourceWriter(zh, { ...meta, learningLanguage: 'zh' })
  chinese.add({ word: '学习', forms: ['學習'], readings: ['xue2 xi2'], content: 'apprendre' })
  chinese.finish()
})

const words = (db: SqlWriteDb, language: 'en' | 'zh', query: string) =>
  lookupSource(db, language, query).map((h) => `${h.word}:${h.match}`)

describe('dictionary files', () => {
  it('describes itself', () => {
    expect(readSourceMeta(en)).toEqual({ ...meta, entries: 4 })
    expect(readSourceMeta(new Database(':memory:'))).toBeNull()
  })

  it('finds headwords without regard to case, then stored forms', () => {
    expect(words(en, 'en', ' RUN ')).toEqual(['run:headword'])
    expect(words(en, 'en', 'ran')).toEqual(['run:form'])
    expect(words(en, 'en', 'case')).toEqual(['box:form'])
  })

  it('prefers an inflected word of its own over a guessed base form', () => {
    expect(words(en, 'en', 'running')).toEqual(['Running:headword'])
    expect(words(en, 'en', 'runs')).toEqual(['run:base'])
    expect(words(en, 'en', 'boxes')).toEqual(['box:base'])
    expect(words(en, 'en', 'zebra')).toEqual([])
  })

  it('finds Mandarin by either script and by pinyin however it is typed', () => {
    for (const query of ['学习', '學習']) expect(words(zh, 'zh', query)).toHaveLength(1)
    for (const query of ['xuexi', 'xue2 xi2', 'xué xí'])
      expect(words(zh, 'zh', query)).toEqual(['学习:reading'])
    expect(searchSource(zh, 'zh', 'xue').map((h) => h.word)).toEqual(['学习'])
  })

  it('searches by prefix with the exact word first', () => {
    expect(searchSource(en, 'en', 'run').map((h) => h.word)).toEqual(['run', 'rune', 'Running'])
    expect(searchSource(en, 'en', '')).toEqual([])
  })

  it('guesses English base forms', () => {
    expect(englishBaseForms('studies')).toContain('study')
    expect(englishBaseForms('stopped')).toContain('stop')
    expect(englishBaseForms('making')).toContain('make')
    expect(englishBaseForms('biggest')).toContain('big')
    expect(englishBaseForms('went')).toContain('go')
  })
})
