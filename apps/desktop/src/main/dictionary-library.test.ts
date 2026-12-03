import Database from 'better-sqlite3'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  EMPTY_REGISTRY,
  createSourceWriter,
  type RegistryState,
  type SourceEntry,
  type SourceMeta,
} from '@engclaw/dictionary'
import { agentDictionarySource } from './agent/dictionary-source'
import { ChineseDictionary, readCedict } from './chinese-dictionary'
import { BUILTIN_CHINESE, BUILTIN_ENGLISH, DictionaryLibrary } from './dictionary-library'

const data = (name: string) =>
  fileURLToPath(new URL(`../../resources/data/${name}`, import.meta.url))
const chinese = new ChineseDictionary(() => readCedict(data('cedict.txt.gz')))
let english: Database.Database

beforeAll(() => {
  english = new Database(data('dictionary.sqlite'), { readonly: true, fileMustExist: true })
})
afterAll(() => english.close())

const meta = (over: Partial<SourceMeta> = {}): SourceMeta => ({
  name: 'Mine',
  origin: 'imported',
  learningLanguage: 'en',
  targetLanguage: 'vi',
  source: 'fixture',
  license: '',
  attribution: '',
  url: '',
  version: '1',
  contentFormat: 'text',
  ...over,
})

describe('dictionary library', () => {
  let dir: string
  let library: DictionaryLibrary
  let state: Record<string, RegistryState>

  const open = () => {
    const description = {
      origin: 'builtin' as const,
      targetLanguage: 'en',
      source: '',
      license: '',
      attribution: '',
      url: '',
      version: '',
      bytes: 0,
      entries: 0,
    }
    return new DictionaryLibrary({
      directory: join(dir, 'dictionaries'),
      registry: {
        get: (language) => state[language] ?? EMPTY_REGISTRY,
        set: (language, next) => (state[language] = next),
      },
      openFile: (path) => new Database(path, { readonly: true, fileMustExist: true }),
      english: () => english,
      chinese,
      builtins: {
        [BUILTIN_ENGLISH]: {
          ...description,
          id: BUILTIN_ENGLISH,
          name: 'English',
          learningLanguage: 'en',
        },
        [BUILTIN_CHINESE]: {
          ...description,
          id: BUILTIN_CHINESE,
          name: 'CC-CEDICT',
          learningLanguage: 'zh',
        },
      },
    })
  }

  const build = (entries: Iterable<SourceEntry>, over: Partial<SourceMeta> = {}) => {
    const path = join(dir, 'building.tmp')
    const db = new Database(path)
    const writer = createSourceWriter(db, meta(over))
    for (const entry of entries) writer.add(entry)
    writer.finish()
    db.close()
    return path
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'engclaw-dict-'))
    state = {}
    library = open()
  })
  afterEach(() => {
    library.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const ids = (language: 'en' | 'zh' = 'en') => library.list(language).map((d) => d.id)
  const answers = (word: string, language: 'en' | 'zh' = 'en') =>
    library.lookup(language, word).results.map((r) => r.dictionaryId)

  it('has the built-in sources before anything is installed', () => {
    expect(ids()).toEqual([BUILTIN_ENGLISH])
    expect(ids('zh')).toEqual([BUILTIN_CHINESE])
    const [result] = library.lookup('en', 'running').results
    expect(result!.entries[0]).toMatchObject({ word: 'running', match: 'headword' })
    expect(library.lookup('zh', '学习').results[0]!.entries[0]!.content.format).toBe('senses')
    expect(answers('xuexi', 'zh')).toEqual([BUILTIN_CHINESE])
  })

  it('finds built-in words whatever their spelling holds', () => {
    for (const word of ["o'clock", 'ice cream', 'well-known', 'Polish'])
      expect(answers(word), word).toEqual([BUILTIN_ENGLISH])
    expect(answers('!!!')).toEqual([])
  })

  it('answers from every dictionary in use, the default first', () => {
    library.install('mine', build([{ word: 'water', content: 'nước' }]))
    expect(answers('water')).toEqual([BUILTIN_ENGLISH, 'mine'])
    library.configure('en', { action: 'default', id: 'mine' })
    expect(answers('waters')).toEqual(['mine', BUILTIN_ENGLISH])
    library.configure('en', { action: 'disable', id: BUILTIN_ENGLISH })
    expect(answers('water')).toEqual(['mine'])
  })

  it('keeps each learning language to its own dictionaries', () => {
    library.install('zh-vi', build([{ word: '水', content: 'nước' }], { learningLanguage: 'zh' }))
    expect(ids()).toEqual([BUILTIN_ENGLISH])
    expect(ids('zh')).toEqual([BUILTIN_CHINESE, 'zh-vi'])
  })

  it('finds installed files again on the next start and ignores foreign ones', () => {
    library.install('mine', build([{ word: 'water', content: 'nước' }]))
    writeFileSync(join(dir, 'dictionaries', 'junk.dict.sqlite'), 'not a database')
    library.close()
    library = open()
    expect(ids()).toEqual([BUILTIN_ENGLISH, 'mine'])
    expect(library.list('en')[1]).toMatchObject({ entries: 1, origin: 'imported' })
  })

  it('replaces a dictionary with the same id and refuses a built-in id or a bad file', () => {
    library.install('mine', build([{ word: 'water', content: 'old' }]))
    library.install('mine', build([{ word: 'water', content: 'new' }]))
    expect(library.lookup('en', 'water').results[1]!.entries[0]!.content).toEqual({
      format: 'text',
      body: 'new',
    })
    expect(() => library.install(BUILTIN_ENGLISH, build([]))).toThrow(/reserved/)
    const bad = join(dir, 'bad.tmp')
    new Database(bad).exec('CREATE TABLE x (y)').close()
    expect(() => library.install('bad', bad)).toThrow(/not a dictionary/)
  })

  it('removes an installed dictionary and hands the default on; built-ins stay', () => {
    library.install('mine', build([{ word: 'water', content: 'nước' }]))
    library.configure('en', { action: 'default', id: 'mine' })
    expect(library.remove('en', 'mine')).toMatchObject([{ id: BUILTIN_ENGLISH, isDefault: true }])
    expect(library.remove('en', BUILTIN_ENGLISH)).toHaveLength(1)
  })

  it('never shows the agent the text of an imported dictionary', () => {
    library.install('mine', build([{ word: 'zzyzxq', content: 'private text' }]))
    expect(answers('zzyzxq')).toEqual(['mine'])
    const agent = agentDictionarySource(
      () => english,
      chinese,
      () => 'en',
    )
    expect(agent.lookup('zzyzxq')).toBeNull()
    expect(JSON.stringify(agent.lookup('water'))).not.toContain('private text')
  })

  it('stays fast with several large dictionaries', () => {
    function* many(): Generator<SourceEntry> {
      for (let i = 0; i < 60_000; i++)
        yield { word: `word${i.toString(36)}`, content: `meaning ${i}`, forms: [`word${i}s`] }
    }
    for (const id of ['big-a', 'big-b', 'big-c']) library.install(id, build(many()))
    library.lookup('en', 'water')
    const start = performance.now()
    for (let i = 0; i < 100; i++) library.lookup('en', `word${(i * 997).toString(36)}`)
    for (let i = 0; i < 100; i++) library.lookup('en', `missing${i}ing`)
    expect((performance.now() - start) / 200).toBeLessThan(100)
  }, 60_000)
})
