import type { ModelProgress, ModelStatus } from '@engclaw/ipc-contract'
import type { LauncherNotice } from '@/components/home/home-launcher'

export interface Aggregate {
  receivedBytes: number
  totalBytes: number
  /** Whole percent, 0-100. */
  percent: number
}

/** Combined progress over the models still to download (a finished one counts in full). */
export function aggregateProgress(
  models: Pick<ModelStatus, 'id' | 'sizeBytes'>[],
  progress: Record<string, ModelProgress | undefined>,
): Aggregate {
  let receivedBytes = 0
  let totalBytes = 0
  for (const m of models) {
    const p = progress[m.id]
    totalBytes += m.sizeBytes
    receivedBytes += p
      ? Math.min(p.phase === 'ready' ? m.sizeBytes : p.receivedBytes, m.sizeBytes)
      : 0
  }
  const percent = totalBytes > 0 ? Math.min(100, Math.floor((receivedBytes / totalBytes) * 100)) : 0
  return { receivedBytes, totalBytes, percent }
}

/** Why the download cannot start in the current folder, or null when it can. */
export function spaceProblem(
  needBytes: number,
  disk: { writable: boolean; freeBytes: number } | null,
  marginBytes = 256 * 1024 * 1024,
): 'NOT_WRITABLE' | 'DISK_SPACE' | null {
  if (!disk) return null
  if (!disk.writable) return 'NOT_WRITABLE'
  return disk.freeBytes < needBytes + marginBytes ? 'DISK_SPACE' : null
}

/** Disk space the old files of these models take; installing them frees it. */
export const freedBytes = (models: Pick<ModelStatus, 'freedBytes'>[]): number =>
  models.reduce((n, m) => n + m.freedBytes, 0)

/** The download does not fit now, but would once the old files were deleted. */
export function removingOldMakesRoom(
  models: Pick<ModelStatus, 'sizeBytes' | 'freedBytes'>[],
  disk: { writable: boolean; freeBytes: number } | null,
  marginBytes?: number,
): boolean {
  const need = models.reduce((n, m) => n + m.sizeBytes, 0)
  if (!disk || spaceProblem(need, disk, marginBytes) !== 'DISK_SPACE') return false
  const after = { ...disk, freeBytes: disk.freeBytes + freedBytes(models) }
  return spaceProblem(need, after, marginBytes) === null
}

export interface ModelsSummary {
  /** `update`: everything left to download replaces something already installed. */
  status: 'ready' | 'downloading' | 'missing' | 'update'
  /** Of the run while downloading, otherwise of what is left. */
  aggregate: Aggregate
  freedBytes: number
}

type Summarised = Pick<ModelStatus, 'id' | 'sizeBytes' | 'state' | 'updateAvailable' | 'freedBytes'>

/** The shared download queue, as far as the summary needs it. */
interface Run {
  run: 'idle' | 'downloading' | 'paused' | 'failed'
  queue: Pick<ModelStatus, 'id' | 'sizeBytes'>[]
  progress: Record<string, ModelProgress | undefined>
}

/** The state of the learning language's models: downloading wins over missing, then update. */
export function modelsSummary(
  models: Summarised[],
  progress: Record<string, ModelProgress | undefined>,
  run?: Run,
): ModelsSummary {
  const missing = models.filter((m) => m.state !== 'ready')
  const freed = freedBytes(missing)
  const result = (status: ModelsSummary['status'], aggregate: Aggregate): ModelsSummary => ({
    status,
    aggregate,
    freedBytes: freed,
  })
  // The queue knows the whole run; between two of its models none is downloading.
  if (run?.run === 'downloading' && run.queue.some((q) => missing.some((m) => m.id === q.id)))
    return result('downloading', aggregateProgress(run.queue, run.progress))
  const downloading = missing.filter((m) => m.state === 'downloading')
  if (downloading.length > 0) return result('downloading', aggregateProgress(downloading, progress))
  if (missing.length === 0) return result('ready', aggregateProgress(models, {}))
  const status = missing.every((m) => m.updateAvailable) ? 'update' : 'missing'
  return result(status, aggregateProgress(missing, {}))
}

/**
 * The one notice Home shows, or null when there is nothing to do or the models are not known yet.
 * Offline wins: nothing can be downloaded then.
 */
export function homeNotice(
  models: Summarised[] | null,
  progress: Record<string, ModelProgress | undefined>,
  run: Run,
  online: boolean,
): LauncherNotice | null {
  if (!online) return { kind: 'offline' }
  if (!models) return null
  const { status, aggregate, freedBytes } = modelsSummary(models, progress, run)
  if (status === 'ready') return null
  if (status === 'downloading') return { kind: 'downloading', percent: aggregate.percent }
  const downloadBytes = aggregate.totalBytes
  return status === 'missing'
    ? { kind: 'missing', downloadBytes }
    : { kind: 'update', downloadBytes, freedBytes }
}

/** The app footer's model status. Unknown (list not loaded yet) reads as ready to avoid a flash of "missing". */
export function footerModelsStatus(models: Summarised[] | null): ModelsSummary['status'] {
  return models ? modelsSummary(models, {}).status : 'ready'
}
