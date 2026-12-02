import type { ModelsDiskInfo, ModelStatus } from '@engclaw/ipc-contract'
import type { ModelRow, ModelsProblem, ModelsView } from '@/components/onboarding/models-step-view'
import { aggregateProgress, freedBytes, removingOldMakesRoom, spaceProblem } from './model-download'
import type { QueueState } from './model-queue'

/**
 * What the model step shows, from the models of the learning language, the disk and the shared
 * download queue.
 */
export function modelsView(
  models: readonly ModelStatus[] | null,
  disk: ModelsDiskInfo | null,
  queue: Pick<QueueState, 'run' | 'queue' | 'progress' | 'error' | 'removing'>,
  online: boolean,
  marginBytes?: number,
): ModelsView {
  if (!models || !disk)
    return {
      rows: null,
      phase: 'idle',
      update: false,
      downloadBytes: 0,
      freedBytes: 0,
      disk: null,
      progress: null,
      problem: null,
    }
  const missing = models.filter((m) => m.state !== 'ready')
  // A run for the other learning language is not this step's business.
  const inRun = queue.queue.filter((q) => models.some((m) => m.id === q.id))
  const running = inRun.length > 0 ? queue.run : 'idle'
  const elsewhere = missing.some((m) => m.state === 'downloading')
  const phase: ModelsView['phase'] =
    missing.length === 0
      ? 'ready'
      : running !== 'idle'
        ? running
        : elsewhere
          ? 'downloading'
          : 'idle'
  const downloadBytes = missing.reduce((n, m) => n + m.sizeBytes, 0)

  const rows: ModelRow[] = models.map((m) => ({
    id: m.id,
    name: m.name,
    license: m.license,
    sizeBytes: m.sizeBytes,
    status:
      m.state === 'ready'
        ? 'installed'
        : m.state === 'downloading'
          ? 'downloading'
          : m.replacesInstalled
            ? 'replace'
            : m.updateAvailable
              ? 'update'
              : 'new',
  }))

  const canRemove = removingOldMakesRoom(missing, disk, marginBytes)
  let problem: ModelsProblem | null = null
  if (phase === 'idle') {
    const space = spaceProblem(downloadBytes, disk, marginBytes)
    if (space === 'NOT_WRITABLE') problem = { kind: 'unwritable', dir: disk.dir }
    else if (space && canRemove) problem = { kind: 'lowDiskUpdate' }
    else if (space)
      problem = { kind: 'lowDisk', neededBytes: downloadBytes, freeBytes: disk.freeBytes }
  } else if (phase === 'failed' && queue.error) {
    if (queue.error === 'DISK_SPACE' && canRemove) problem = { kind: 'lowDiskUpdate' }
    else if (queue.error === 'NETWORK' && !online) problem = { kind: 'offline' }
    else problem = { kind: 'error', code: queue.error }
  }

  const done = aggregateProgress(inRun, queue.progress)
  return {
    rows,
    phase,
    update: missing.some((m) => m.updateAvailable),
    downloadBytes,
    freedBytes: freedBytes(missing),
    disk,
    progress: inRun.length > 0 ? done : null,
    problem,
    removing: queue.removing,
  }
}
