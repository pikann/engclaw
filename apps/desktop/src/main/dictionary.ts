import { CHINESE_ID_BASE, type ChineseDictionary } from './chinese-dictionary'
import { app, BrowserWindow, dialog, net } from 'electron'
import createImportWorker from './dictionary-import/worker?nodeWorker'
import { ImportService } from './dictionary-import/service'
import { t } from './i18n'
import Database from 'better-sqlite3'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { getRoot, getWord, listRootOrigins, listRoots, searchWords } from '@engclaw/dictionary'
import { IPC, type LearningLanguage } from '@engclaw/ipc-contract'
import { BUILTIN_CHINESE, BUILTIN_ENGLISH, DictionaryLibrary } from './dictionary-library'
import { mergeResults } from './dictionary-search'
import { handle } from './ipc'
import type { Store } from './store'
import { WordImageService } from './word-image'

const resourcePath = (name: string): string =>
  app.isPackaged
    ? join(process.resourcesPath, name)
    : join(app.getAppPath(), 'resources', 'data', name)
const dictionaryPath = (): string => resourcePath('dictionary.sqlite')

const size = (path: string): number => {
  try {
    return statSync(path).size
  } catch {
    return 0
  }
}

const libraryDirectory = (): string => join(app.getPath('userData'), 'dictionaries')

const IMPORT_EXTENSIONS = [
  'ifo',
  'mdx',
  'mobi',
  'prc',
  'azw',
  'zip',
  'tar',
  'gz',
  'tgz',
  'bz2',
  'tbz2',
  'xz',
  'txz',
]

function createLibrary(
  store: Store,
  chinese: ChineseDictionary,
  english: () => Database.Database,
): DictionaryLibrary {
  let englishCount: number | undefined
  const builtin = {
    origin: 'builtin' as const,
    targetLanguage: 'en',
    attribution: '',
    version: '',
  }
  return new DictionaryLibrary({
    directory: libraryDirectory(),
    registry: {
      get: (language) => store.settings.dictionaries(language),
      set: (language, state) => store.settings.setDictionaries(language, state),
    },
    openFile: (path) => new Database(path, { readonly: true, fileMustExist: true }),
    english,
    chinese,
    builtins: {
      [BUILTIN_ENGLISH]: {
        ...builtin,
        id: BUILTIN_ENGLISH,
        name: 'Engclaw English',
        learningLanguage: 'en',
        source: 'Open English WordNet, CMUdict, Wiktionary',
        license: 'CC BY 4.0, BSD-2-Clause, CC BY-SA 4.0',
        url: 'https://github.com/pikann/engclaw',
        bytes: size(dictionaryPath()),
        get entries() {
          return (englishCount ??= (
            english().prepare('SELECT COUNT(*) AS n FROM entries').get() as { n: number }
          ).n)
        },
      },
      [BUILTIN_CHINESE]: {
        ...builtin,
        id: BUILTIN_CHINESE,
        name: 'CC-CEDICT',
        learningLanguage: 'zh',
        source: 'CC-CEDICT contributors, MDBG',
        license: 'CC BY-SA 4.0',
        url: 'https://www.mdbg.net/chinese/dictionary?page=cc-cedict',
        bytes: size(resourcePath('cedict.txt.gz')),
        get entries() {
          return chinese.size()
        },
      },
    },
  })
}

/** Registers the dictionary channels; returns the built-in database opener and the library. */
export function registerDictionaryHandlers(
  store: Store,
  chinese: ChineseDictionary,
): { open: () => Database.Database; library: DictionaryLibrary; clear: () => void } {
  const target = () => store.settings.get().learningLanguage
  let db: Database.Database | undefined
  const open = (): Database.Database =>
    (db ??= new Database(dictionaryPath(), { readonly: true, fileMustExist: true }))

  handle(IPC.dictionarySearch, ({ query, limit = 20, language, installed }) => {
    const own =
      (language ?? target()) === 'zh'
        ? chinese.search(query, limit)
        : searchWords(open(), query, limit)
    return installed
      ? mergeResults(own, library.search(language ?? target(), query, limit), query, limit)
      : own
  })
  handle(IPC.dictionaryWord, ({ id, language }) =>
    (language ?? target()) === 'zh'
      ? chinese.word(id)
      : id < CHINESE_ID_BASE
        ? getWord(open(), id)
        : null,
  )
  handle(IPC.dictionaryRoot, ({ id }) => (target() === 'zh' ? null : getRoot(open(), id)))
  handle(IPC.dictionaryRoots, (req) => ({
    roots: target() === 'zh' ? [] : listRoots(open(), req ?? {}),
    origins: target() === 'zh' ? [] : listRootOrigins(open()),
  }))
  const images = new WordImageService({
    store: store.wordImages,
    fetch: (url, init) => net.fetch(String(url), init as Parameters<typeof net.fetch>[1]),
    enabled: () => store.settings.get().wordImages,
    userAgent: `Engclaw/${app.getVersion()} (https://github.com/pikann/engclaw; word illustrations)`,
  })
  handle(IPC.dictionaryImage, async ({ id }) => {
    if (id >= CHINESE_ID_BASE || target() === 'zh') return null
    const entry = getWord(open(), id)
    if (!entry) return null
    return images.get(
      entry.word,
      entry.senses.some((s) => s.pos === 'n'),
    )
  })
  const library = createLibrary(store, chinese, open)
  const learning = (language?: LearningLanguage) => language ?? target()
  handle(IPC.dictionaryList, (req) => library.list(learning(req?.language)))
  handle(IPC.dictionaryConfigure, ({ language, ...change }) => library.configure(language, change))
  handle(IPC.dictionaryRemove, ({ language, id }) => library.remove(language, id))
  handle(IPC.dictionaryLookup, ({ word, language }) => library.lookup(learning(language), word))
  handle(IPC.dictionaryResource, ({ id, name }) => library.resource(id, name))
  const imports = new ImportService(
    libraryDirectory(),
    library,
    (task) => createImportWorker({ workerData: task }),
    (progress) => {
      for (const w of BrowserWindow.getAllWindows())
        w.webContents.send(IPC.dictionaryImportProgress, progress)
    },
  )
  handle(IPC.dictionaryImportPick, async ({ token }, event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: t('dialog.importDictionary'),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: t('dialog.dictionaryFiles'), extensions: IMPORT_EXTENSIONS }],
    }
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (res.canceled || !res.filePaths.length)
      return { ok: false as const, code: 'cancelled' as const, message: 'cancelled' }
    return imports.inspect(token, res.filePaths.slice(0, 40))
  })
  handle(IPC.dictionaryImportDrop, ({ token, paths }) => imports.inspect(token, paths))
  handle(IPC.dictionaryImportStart, ({ token, ...choice }) => imports.start(token, choice))
  handle(IPC.dictionaryImportCancel, ({ token }) => {
    imports.cancel(token)
    return null
  })
  app.on('will-quit', () => {
    void imports.close()
    library.close()
    db?.close()
  })
  const clear = (): void => void imports.close().then(() => library.clear())
  return { open, library, clear }
}
