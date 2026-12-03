import Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_REGISTRY, createSourceWriter, type RegistryState } from '@engclaw/dictionary'
import { Catalog, fileUrl, type ModelManagerDeps, type ProgressEvent } from '@engclaw/models'
import { ChineseDictionary } from './chinese-dictionary'
import { BUILTIN_CHINESE, BUILTIN_ENGLISH, DictionaryLibrary } from './dictionary-library'
import { DictionaryPacks } from './dictionary-packs'

let dir: string
let library: DictionaryLibrary
let requests: string[]
let events: ProgressEvent[]

function packFile(version: string, word: string): Buffer {
  const path = join(dir, `build-${version}`)
  const db = new Database(path)
  const writer = createSourceWriter(db, {
    name: 'English – Vietnamese',
    origin: 'pack',
    learningLanguage: 'en',
    targetLanguage: 'vi',
    source: 'test',
    license: 'CC BY-SA 4.0',
    attribution: 'test',
    url: '',
    version,
    contentFormat: 'senses',
  })
  writer.add({ word: 'water', content: [{ pos: 'n', definition: word }] })
  writer.finish()
  db.close()
  return readFileSync(path)
}

const catalog = (version: string, data: Buffer, sha?: string) =>
  Catalog.parse({
    models: [
      {
        id: 'pack-en-vi',
        name: 'English – Vietnamese',
        license: 'CC BY-SA 4.0',
        repo: 'owner/dictionaries',
        type: 'dataset',
        revision: version,
        dictionary: { learningLanguage: 'en', targetLanguage: 'vi', version, entries: 1 },
        files: [
          {
            path: 'packs/pack-en-vi.dict.sqlite',
            size: data.length,
            sha256: sha ?? createHash('sha256').update(data).digest('hex'),
          },
        ],
      },
    ],
  })

const service = (list: Catalog, data: Buffer) => {
  const fetch: ModelManagerDeps['fetch'] = async (url) => {
    requests.push(url)
    return new Response(new Uint8Array(data))
  }
  return new DictionaryPacks(list, library, {
    directory: join(dir, 'dictionaries', '.downloads'),
    fetch,
    onProgress: (e) => events.push(e),
    sleep: async () => {},
    freeSpace: async () => Number.MAX_SAFE_INTEGER,
  })
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'engclaw-packs-'))
  requests = []
  events = []
  const state: Record<string, RegistryState> = {}
  const builtin = (id: string) => ({
    id,
    name: id,
    origin: 'builtin' as const,
    learningLanguage: 'en' as const,
    targetLanguage: 'en',
    source: '',
    license: '',
    attribution: '',
    url: '',
    version: '',
    bytes: 0,
    entries: 0,
  })
  library = new DictionaryLibrary({
    directory: join(dir, 'dictionaries'),
    registry: { get: (l) => state[l] ?? EMPTY_REGISTRY, set: (l, s) => (state[l] = s) },
    openFile: (p) => new Database(p, { readonly: true }),
    english: () => new Database(':memory:'),
    chinese: new ChineseDictionary(() => ''),
    builtins: {
      [BUILTIN_ENGLISH]: builtin(BUILTIN_ENGLISH),
      [BUILTIN_CHINESE]: builtin(BUILTIN_CHINESE),
    },
  })
})
afterEach(() => {
  library.close()
  rmSync(dir, { recursive: true, force: true })
})

const answer = () =>
  library.lookup('en', 'water').results.find((r) => r.dictionaryId === 'pack-en-vi')

describe('dictionary packs', () => {
  it('fetches nothing until asked', () => {
    const data = packFile('1', 'nước')
    expect(service(catalog('1', data), data).list('en')).toMatchObject([
      { id: 'pack-en-vi', installed: false, updateAvailable: false, sizeBytes: data.length },
    ])
    expect(requests).toEqual([])
  })

  it('downloads from the pinned dataset revision and installs the verified file', async () => {
    const data = packFile('1', 'nước')
    const list = catalog('1', data)
    const packs = service(list, data)
    await packs.download('pack-en-vi')
    expect(requests).toEqual([fileUrl(list.models[0]!, list.models[0]!.files[0]!)])
    expect(requests[0]).toContain('/datasets/owner/dictionaries/resolve/1/packs/')
    expect(packs.list('en')[0]).toMatchObject({ installed: true, updateAvailable: false })
    expect(answer()).toBeDefined()
    expect(events.at(-1)!.phase).toBe('ready')
    expect(readdirSync(join(dir, 'dictionaries', '.downloads'))).toEqual([])
  })

  it('applies the choices made before the pack arrived', async () => {
    const data = packFile('1', 'nước')
    await service(catalog('1', data), data).download('pack-en-vi', {
      makeDefault: true,
      switchOff: [BUILTIN_ENGLISH],
    })
    expect(library.list('en')).toMatchObject([
      { id: BUILTIN_ENGLISH, enabled: false },
      { id: 'pack-en-vi', enabled: true, isDefault: true },
    ])
  })

  it('offers the newer pack of an app update and replaces the old one', async () => {
    const old = packFile('1', 'cũ')
    await service(catalog('1', old), old).download('pack-en-vi')
    const fresh = packFile('2', 'mới')
    const packs = service(catalog('2', fresh), fresh)
    expect(packs.list('en')[0]).toMatchObject({ installed: true, updateAvailable: true })
    await packs.download('pack-en-vi')
    expect(packs.list('en')[0]).toMatchObject({ updateAvailable: false })
    expect(answer()!.entries[0]!.content).toMatchObject({ senses: [{ definition: 'mới' }] })
    expect(library.list('en')).toHaveLength(2)
  })

  it('installs nothing whose checksum is wrong', async () => {
    const data = packFile('1', 'nước')
    const packs = service(catalog('1', data, '0'.repeat(64)), data)
    await expect(packs.download('pack-en-vi')).rejects.toMatchObject({ code: 'CHECKSUM' })
    expect(packs.list('en')[0]).toMatchObject({ installed: false })
  })
})
