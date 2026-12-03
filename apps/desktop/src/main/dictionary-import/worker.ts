import { parentPort, workerData } from 'node:worker_threads'
import Database from 'better-sqlite3'
import { ImportError, LIMITS } from './common'
import { inspectImport, stageFiles, writeImport } from './pipeline'
import type { WorkerMessage, WorkerTask } from './protocol'

const post = (message: WorkerMessage) => parentPort!.postMessage(message)

let reported = 0
const report = (phase: 'unpacking' | 'importing') => (done: number, total: number) => {
  const now = Date.now()
  if (now - reported < 100 && done !== total) return
  reported = now
  post({ type: 'progress', phase, done, total })
}

async function run(task: WorkerTask): Promise<void> {
  if (task.kind === 'inspect') {
    const files = await stageFiles(task.paths, task.workDirectory, LIMITS, report('unpacking'))
    post({ type: 'inspected', files, preview: await inspectImport(files, task.workDirectory) })
    return
  }
  const entries = await writeImport(
    task.files,
    task.workDirectory,
    task.output,
    task.choice,
    (path) => new Database(path),
    report('importing'),
  )
  post({ type: 'imported', entries })
}

run(workerData as WorkerTask).catch((error: unknown) => {
  console.error('dictionary import:', error)
  post({
    type: 'failed',
    code: error instanceof ImportError ? error.code : 'failed',
    message: error instanceof Error ? error.message : String(error),
  })
})
