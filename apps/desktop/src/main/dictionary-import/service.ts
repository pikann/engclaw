/** One import at a time each in its own folder, which goes away however the import ends. */
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type {
  DictionaryImportInspectResult,
  DictionaryImportProgress,
  DictionaryImportResult,
} from '@engclaw/ipc-contract'
import type { DictionaryLibrary } from '../dictionary-library'
import type { StagedFile } from './common'
import { importedId, type ImportChoice } from './pipeline'
import type { WorkerMessage, WorkerTask } from './protocol'

const PREFIX = '.import-'

export interface ImportWorker {
  on(event: 'message', listener: (message: WorkerMessage) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
  on(event: 'exit', listener: (code: number) => void): unknown
  terminate(): Promise<unknown>
}

interface Job {
  directory: string
  files?: StagedFile[]
  worker?: ImportWorker
  cancel?: () => void
}

type Outcome = Exclude<WorkerMessage, { type: 'progress' }>

export class ImportService {
  private readonly jobs = new Map<string, Job>()

  constructor(
    private readonly directory: string,
    private readonly library: DictionaryLibrary,
    private readonly spawn: (task: WorkerTask) => ImportWorker,
    private readonly onProgress: (progress: DictionaryImportProgress) => void,
  ) {
    this.sweep()
  }

  /** Removes whatever an import interrupted by a crash or a quit left behind. */
  private sweep(): void {
    try {
      for (const name of readdirSync(this.directory))
        if (name.startsWith(PREFIX))
          rmSync(join(this.directory, name), { recursive: true, force: true })
    } catch {
      // nothing has been imported yet
    }
  }

  private run(token: string, job: Job, task: WorkerTask): Promise<Outcome> {
    return new Promise((resolve) => {
      const worker = this.spawn(task)
      job.worker = worker
      let settled = false
      const settle = (outcome: Outcome) => {
        if (settled) return
        settled = true
        job.worker = undefined
        job.cancel = undefined
        resolve(outcome)
        void worker.terminate()
      }
      const failed = (message: string) => settle({ type: 'failed', code: 'failed', message })
      job.cancel = () => {
        if (settled) return
        settled = true
        // The folder is removed only once the thread has let go of its files.
        void worker.terminate().then(() => {
          job.worker = undefined
          resolve({ type: 'failed', code: 'cancelled', message: 'cancelled' })
        })
      }
      worker.on('message', (message) => {
        if (message.type !== 'progress') return settle(message)
        const { phase, done, total } = message
        this.onProgress({ token, phase, done, total })
      })
      worker.on('error', (error) => failed(error.message))
      worker.on('exit', () => failed('the import stopped unexpectedly'))
    })
  }

  private discard(token: string): void {
    const job = this.jobs.get(token)
    this.jobs.delete(token)
    if (job) rmSync(job.directory, { recursive: true, force: true })
  }

  /** Unpacks and recognises the files, so the user can confirm what is about to be imported. */
  async inspect(token: string, paths: string[]): Promise<DictionaryImportInspectResult> {
    if (this.jobs.has(token))
      return { ok: false, code: 'failed', message: 'this import already exists' }
    const job: Job = { directory: join(this.directory, `${PREFIX}${token}`) }
    mkdirSync(job.directory, { recursive: true })
    this.jobs.set(token, job)
    const outcome = await this.run(token, job, {
      kind: 'inspect',
      paths,
      workDirectory: job.directory,
    })
    if (outcome.type === 'inspected') {
      job.files = outcome.files
      return { ok: true, token, preview: outcome.preview }
    }
    this.discard(token)
    return failure(outcome)
  }

  async start(token: string, choice: ImportChoice): Promise<DictionaryImportResult> {
    const job = this.jobs.get(token)
    if (!job?.files || job.worker)
      return { ok: false, code: 'failed', message: 'this import is no longer available' }
    const output = join(job.directory, 'dictionary.sqlite')
    const outcome = await this.run(token, job, {
      kind: 'write',
      files: job.files,
      workDirectory: job.directory,
      output,
      choice,
    })
    try {
      if (outcome.type !== 'imported') return failure(outcome)
      const id = importedId(choice)
      this.library.install(id, output)
      // A newly imported dictionary is turned on and becomes the default (D58).
      this.library.configure(choice.learningLanguage, { action: 'default', id })
      const dictionary = this.library.list(choice.learningLanguage).find((d) => d.id === id)!
      return { ok: true, dictionary }
    } catch (error) {
      return { ok: false, code: 'failed', message: (error as Error).message }
    } finally {
      this.discard(token)
    }
  }

  cancel(token: string): void {
    const job = this.jobs.get(token)
    if (!job) return
    // A running step discards its own job once it settles; a waiting one is discarded here.
    if (job.cancel) job.cancel()
    else this.discard(token)
  }

  /** Stops everything, for quitting and for "delete all data". */
  async close(): Promise<void> {
    const jobs = [...this.jobs]
    this.jobs.clear()
    await Promise.all(
      jobs.map(async ([, job]) => {
        job.cancel?.()
        await job.worker?.terminate()
        rmSync(job.directory, { recursive: true, force: true })
      }),
    )
  }
}

const failure = (
  outcome: Outcome,
): { ok: false; code: Extract<Outcome, { type: 'failed' }>['code']; message: string } =>
  outcome.type === 'failed'
    ? { ok: false, code: outcome.code, message: outcome.message }
    : { ok: false, code: 'failed', message: 'unexpected answer' }
