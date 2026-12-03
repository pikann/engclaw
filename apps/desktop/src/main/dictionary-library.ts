import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type Database from 'better-sqlite3'
import {
  SOURCE_FILE_SUFFIX,
  changeRegistry,
  forgetDictionary,
  getWord,
  lookupSource,
  normalizeKey,
  readResource,
  searchSource,
  STYLE_RESOURCE,
  englishBaseForms,
  readSourceMeta,
  resolveRegistry,
  type PackSense,
  type RegistryChange,
  type RegistryState,
  type SourceHit,
  type SourceMeta,
} from '@engclaw/dictionary'
import {
  DictionaryId,
  type DictionaryEntry,
  type DictionaryLookupResult,
  type InstalledDictionary,
  type LearningLanguage,
} from '@engclaw/ipc-contract'
import type { ChineseDictionary } from './chinese-dictionary'

export const BUILTIN_ENGLISH = 'builtin-en'
export const BUILTIN_CHINESE = 'cc-cedict'

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  css: 'text/css',
}

type Description = Omit<InstalledDictionary, 'enabled' | 'isDefault'>

export interface RegistryStore {
  get(language: LearningLanguage): RegistryState
  set(language: LearningLanguage, state: RegistryState): void
}

export interface LibraryOptions {
  /** Folder holding installed packs and imported dictionaries. */
  directory: string
  registry: RegistryStore
  openFile(path: string): Database.Database
  english(): Database.Database
  chinese: ChineseDictionary
  builtins: Record<typeof BUILTIN_ENGLISH | typeof BUILTIN_CHINESE, Description>
}

interface Installed {
  description: Description
  meta: SourceMeta
  path: string
  db: Database.Database
}

/** Every dictionary the app can read: the two built-in sources and the installed files. */
export class DictionaryLibrary {
  private installed: Map<string, Installed> | undefined

  constructor(private readonly options: LibraryOptions) {}

  private files(): Map<string, Installed> {
    if (this.installed) return this.installed
    this.installed = new Map()
    let names: string[] = []
    try {
      names = readdirSync(this.options.directory)
    } catch {
      // nothing installed yet
    }
    for (const name of names.sort()) {
      if (name.endsWith(SOURCE_FILE_SUFFIX)) this.open(name.slice(0, -SOURCE_FILE_SUFFIX.length))
    }
    return this.installed
  }

  private path(id: string): string {
    return join(this.options.directory, `${id}${SOURCE_FILE_SUFFIX}`)
  }

  /** Opens one file; an unreadable or foreign file is left alone and not listed. */
  private open(id: string): Installed | null {
    if (!DictionaryId.safeParse(id).success || Object.hasOwn(this.options.builtins, id)) return null
    const path = this.path(id)
    let db: Database.Database | undefined
    try {
      db = this.options.openFile(path)
      const meta = readSourceMeta(db)
      if (!meta) throw new Error('not a dictionary')
      const { entries, name, origin, learningLanguage, targetLanguage } = meta
      const { source, license, attribution, url, version } = meta
      const description = { id, name, origin, learningLanguage, targetLanguage, entries }
      const credits = { source, license, attribution, url, version }
      const item: Installed = {
        description: { ...description, ...credits, bytes: statSync(path).size },
        meta,
        path,
        db,
      }
      this.installed!.set(id, item)
      return item
    } catch {
      db?.close()
      return null
    }
  }

  private descriptions(language: LearningLanguage): Description[] {
    const builtin = this.options.builtins[language === 'zh' ? BUILTIN_CHINESE : BUILTIN_ENGLISH]
    return [
      builtin,
      ...[...this.files().values()]
        .map((f) => f.description)
        .filter((d) => d.learningLanguage === language),
    ]
  }

  /** Installed dictionaries for a learning language, in the user's order. */
  list(language: LearningLanguage): InstalledDictionary[] {
    const all = this.descriptions(language)
    const byId = new Map(all.map((d) => [d.id, d]))
    return resolveRegistry(
      this.options.registry.get(language),
      all.map((d) => d.id),
    ).map((r) => ({ ...byId.get(r.id)!, enabled: r.enabled, isDefault: r.isDefault }))
  }

  configure(language: LearningLanguage, change: RegistryChange): InstalledDictionary[] {
    const ids = this.descriptions(language).map((d) => d.id)
    this.options.registry.set(
      language,
      changeRegistry(this.options.registry.get(language), ids, change),
    )
    return this.list(language)
  }

  /**
   * Moves a finished dictionary file into the library, replacing one with the same id. The file
   * must be on the same volume (build it inside the library's folder).
   */
  install(id: string, file: string): InstalledDictionary {
    DictionaryId.parse(id)
    if (Object.hasOwn(this.options.builtins, id)) throw new Error('reserved dictionary id')
    const probe = this.options.openFile(file)
    let meta: SourceMeta | null
    try {
      meta = readSourceMeta(probe)
    } finally {
      probe.close()
    }
    if (!meta) throw new Error('not a dictionary file')
    this.files()
    mkdirSync(this.options.directory, { recursive: true })
    this.release(id)
    renameSync(file, this.path(id))
    if (!this.open(id)) throw new Error('the dictionary could not be opened')
    return this.list(meta.learningLanguage).find((d) => d.id === id)!
  }

  /** Deletes an installed dictionary; built-in ones stay. */
  remove(language: LearningLanguage, id: string): InstalledDictionary[] {
    const item = this.files().get(id)
    if (item) {
      const own = item.meta.learningLanguage
      const ids = this.descriptions(own).map((d) => d.id)
      this.options.registry.set(own, forgetDictionary(this.options.registry.get(own), ids, id))
      this.release(id)
      rmSync(item.path, { force: true })
    }
    return this.list(language)
  }

  /** Deletes every installed dictionary ("delete all data"). */
  clear(): void {
    this.close()
    rmSync(this.options.directory, { recursive: true, force: true })
  }

  private release(id: string): void {
    this.installed?.get(id)?.db.close()
    this.installed?.delete(id)
  }

  close(): void {
    for (const id of [...(this.installed?.keys() ?? [])]) this.release(id)
    this.installed = undefined
  }

  /** Words starting with the query in the installed dictionaries in use, default first. */
  search(language: LearningLanguage, query: string, limit = 20): { word: string; from: string }[] {
    const found = new Map<string, { word: string; from: string }>()
    const inUse = this.list(language)
      .filter((d) => d.enabled && d.origin !== 'builtin')
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
    for (const d of inUse) {
      try {
        const file = this.files().get(d.id)!
        for (const { word } of searchSource(file.db, language, query, limit)) {
          const key = normalizeKey(word)
          if (!found.has(key)) found.set(key, { word, from: d.name })
        }
      } catch (error) {
        console.error(`dictionary ${d.id}:`, error)
      }
    }
    return [...found.values()]
  }

  /** A file an installed dictionary carries with its articles. */
  resource(id: string, name: string): { mime: string; data: Uint8Array } | null {
    const file = this.files().get(id)
    const data = file && readResource(file.db, name)
    if (!data) return null
    const extension = name === STYLE_RESOURCE ? 'css' : name.slice(name.lastIndexOf('.') + 1)
    return { mime: MIME[extension] ?? 'application/octet-stream', data: new Uint8Array(data) }
  }

  /** What every dictionary in use says about a word, the default's answer first. */
  lookup(language: LearningLanguage, word: string): DictionaryLookupResult {
    const list = this.list(language)
    const preferred = list.find((d) => d.isDefault)!
    const inUse = list
      .filter((d) => d.enabled)
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
    const results = inUse.flatMap((d) => {
      let entries: DictionaryEntry[] = []
      try {
        if (d.id === BUILTIN_ENGLISH) entries = this.lookupEnglish(word)
        else if (d.id === BUILTIN_CHINESE) entries = this.lookupChinese(word)
        else {
          const file = this.files().get(d.id)!
          entries = lookupSource(file.db, language, word).map((hit) => fileEntry(file.meta, hit))
        }
      } catch (error) {
        // One damaged dictionary must not hide the others.
        console.error(`dictionary ${d.id}:`, error)
      }
      return entries.length
        ? [
            {
              dictionaryId: d.id,
              name: d.name,
              targetLanguage: d.targetLanguage,
              isDefault: d.isDefault,
              entries,
            },
          ]
        : []
    })
    return { defaultDictionary: { id: preferred.id, name: preferred.name }, results }
  }

  private lookupEnglish(word: string): DictionaryEntry[] {
    const db = this.options.english()
    // The shipped database indexes words for full-text search only: find through that, then
    // keep the exact spelling.
    const byNorm = db.prepare(
      `SELECT e.id FROM entries_fts f JOIN entries e ON e.id = f.rowid
       WHERE entries_fts MATCH ? AND e.norm = ? ORDER BY e.id LIMIT 4`,
    )
    const exact = (word: string) => {
      const tokens = word.match(/[\p{L}\p{N}]+/gu)
      return tokens ? (byNorm.all(`"${tokens.join(' ')}"`, word) as { id: number }[]) : []
    }
    const norm = normalizeKey(word)
    let match: DictionaryEntry['match'] = 'headword'
    let rows = exact(norm)
    for (const base of rows.length ? [] : englishBaseForms(norm)) {
      rows = exact(base)
      match = 'base'
      if (rows.length) break
    }
    return rows.flatMap(({ id }) => {
      const entry = getWord(db, id)
      if (!entry) return []
      return [
        {
          word: entry.word,
          wordId: id,
          match,
          readings: entry.pronunciations,
          content: {
            format: 'senses' as const,
            senses: entry.senses.map(({ pos, definition, example }) => ({
              pos,
              definition,
              example,
            })),
          },
        },
      ]
    })
  }

  private lookupChinese(word: string): DictionaryEntry[] {
    return this.options.chinese.exact(word).map(({ entry, match }) => ({
      word: entry.word,
      wordId: entry.id,
      match,
      readings: entry.pinyin ? [entry.pinyin] : [],
      content: {
        format: 'senses' as const,
        senses: entry.senses.map(({ pos, definition, example }) => ({ pos, definition, example })),
      },
    }))
  }
}

function fileEntry(meta: SourceMeta, hit: SourceHit): DictionaryEntry {
  const content: DictionaryEntry['content'] =
    meta.contentFormat === 'senses'
      ? {
          format: 'senses',
          senses: (JSON.parse(hit.content) as PackSense[]).map((s) => ({
            pos: s.pos ?? '',
            definition: s.definition,
            example: s.example ?? null,
          })),
        }
      : { format: meta.contentFormat, body: hit.content }
  return { word: hit.word, match: hit.match, readings: hit.readings, content }
}
