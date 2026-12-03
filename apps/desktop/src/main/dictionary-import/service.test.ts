import Database from 'better-sqlite3'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_REGISTRY, type RegistryState } from '@engclaw/dictionary'
import type { DictionaryImportProgress } from '@engclaw/ipc-contract'
import { ChineseDictionary } from '../chinese-dictionary'
import { BUILTIN_CHINESE, BUILTIN_ENGLISH, DictionaryLibrary } from '../dictionary-library'
import { ImportError } from './common'
import { starDict } from './fixtures'
import { inspectImport, stageFiles, writeImport } from './pipeline'
import type { WorkerMessage, WorkerTask } from './protocol'
import { ImportService, type ImportWorker } from './service'

/** Runs the worker's task in this thread; `stall` leaves a write hanging so it can be cancelled. */
function inThread(task: WorkerTask, stall: boolean): ImportWorker {
  const listeners: ((m: WorkerMessage) => void)[] = []
  const send = (m: WorkerMessage) => listeners.forEach((l) => l(m))
  void (async () => {
    await Promise.resolve()
    try {
      if (task.kind === 'inspect') {
        const files = await stageFiles(task.paths, task.workDirectory)
        send({ type: 'inspected', files, preview: await inspectImport(files, task.workDirectory) })
      } else if (stall) {
        writeFileSync(task.output, 'half written')
        send({ type: 'progress', phase: 'importing', done: 1, total: 2 })
      } else {
        const entries = await writeImport(
          task.files,
          task.workDirectory,
          task.output,
          task.choice,
          (p) => new Database(p),
        )
        send({ type: 'imported', entries })
      }
    } catch (error) {
      const code = error instanceof ImportError ? error.code : 'failed'
      send({ type: 'failed', code, message: String(error) })
    }
  })()
  return {
    on: (event: string, listener: (value: never) => void) => {
      if (event === 'message') listeners.push(listener as (m: WorkerMessage) => void)
    },
    terminate: async () => 0,
  }
}

describe('ImportService', () => {
  let dir: string
  let libraryDir: string
  let library: DictionaryLibrary
  let progress: DictionaryImportProgress[]
  let stall: boolean
  let service: ImportService
  const choice = { name: 'Tiny', learningLanguage: 'en' as const, targetLanguage: 'vi' }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'engclaw-service-'))
    libraryDir = join(dir, 'dictionaries')
    mkdirSync(join(libraryDir, '.import-left-over'), { recursive: true })
    for (const [name, data] of Object.entries(starDict({ entries: [['water', 'nước']] })))
      writeFileSync(join(dir, name), data)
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
      directory: libraryDir,
      registry: {
        get: (l) => state[l] ?? EMPTY_REGISTRY,
        set: (l, next) => (state[l] = next),
      },
      openFile: (p) => new Database(p, { readonly: true }),
      english: () => new Database(':memory:'),
      chinese: new ChineseDictionary(() => ''),
      builtins: {
        [BUILTIN_ENGLISH]: builtin(BUILTIN_ENGLISH),
        [BUILTIN_CHINESE]: builtin(BUILTIN_CHINESE),
      },
    })
    progress = []
    stall = false
    service = new ImportService(
      libraryDir,
      library,
      (task) => inThread(task, stall),
      (p) => progress.push(p),
    )
  })
  afterEach(() => {
    library.close()
    rmSync(dir, { recursive: true, force: true })
  })

  const inspect = () => service.inspect('token-0001', [join(dir, 'tiny.ifo')])

  it('clears what an interrupted import left', () => {
    expect(readdirSync(libraryDir)).toEqual([])
  })

  it('installs the dictionary, makes it the default and removes the work folder', async () => {
    expect(await inspect()).toMatchObject({ ok: true, preview: { name: 'Tiny', entries: 1 } })
    const result = await service.start('token-0001', choice)
    expect(result).toMatchObject({ ok: true, dictionary: { enabled: true, isDefault: true } })
    expect(readdirSync(libraryDir)).toEqual([expect.stringMatching(/^imp-.*\.dict\.sqlite$/)])
  })

  it('leaves nothing behind when cancelled while writing', async () => {
    await inspect()
    stall = true
    const running = service.start('token-0001', choice)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(progress).toEqual([{ token: 'token-0001', phase: 'importing', done: 1, total: 2 }])
    service.cancel('token-0001')
    expect(await running).toMatchObject({ ok: false, code: 'cancelled' })
    expect(readdirSync(libraryDir)).toEqual([])
  })

  it('leaves nothing behind when cancelled before confirming, or when reading fails', async () => {
    await inspect()
    service.cancel('token-0001')
    expect(readdirSync(libraryDir)).toEqual([])
    expect(await service.start('token-0001', choice)).toMatchObject({ ok: false })
    expect(await service.inspect('token-0002', [join(dir, 'missing.ifo')])).toMatchObject({
      ok: false,
    })
    expect(readdirSync(libraryDir)).toEqual([])
  })
})
