import { useLearningLanguage } from '@/lib/learning-language'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ModelsDiskInfo, ModelStatus } from '@engclaw/ipc-contract'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { formatBytes } from '@/lib/format'
import {
  aggregateProgress,
  freedBytes,
  removingOldMakesRoom,
  spaceProblem,
} from '@/lib/model-download'
import { modelsFor } from '@/lib/onboarding'
import { useModelQueue } from '@/lib/use-model-queue'
import { useModelsFolder } from '@/lib/use-models-folder'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Every model is installed after a download that ran while this dialog was open. */
  onReady: () => void
}

/**
 * First-run prompt for the models an action needs: sizes, licenses, free disk space, an advanced
 * download-folder picker, and aggregated progress with pause/resume, cancel and retry.
 * Pausing keeps the partial files, so resuming (or retrying after a failure) continues from them.
 * The download itself belongs to the shared queue, which setup uses too.
 */
export function ModelDownloadDialog({ open, onOpenChange, onReady }: Props) {
  const language = useLearningLanguage()
  const { t } = useTranslation()
  const [models, setModels] = useState<ModelStatus[]>([])
  const [disk, setDisk] = useState<ModelsDiskInfo | null>(null)
  const [advanced, setAdvanced] = useState(false)
  /** This dialog started the run, so it stays open until the run is stopped. */
  const [owner, setOwner] = useState(false)
  const download = useModelQueue()
  const { run, queue, error, removing, finished, reset } = download

  const refresh = useCallback(async () => {
    const [list, info] = await Promise.all([
      window.engclaw.models.list(),
      window.engclaw.models.diskInfo(),
    ])
    setModels(modelsFor(language, list))
    setDisk(info)
    return modelsFor(language, list)
  }, [language])
  const folder = useModelsFolder(async () => {
    reset()
    await refresh()
  })

  // Read when the dialog opens, without making a later run reopen it.
  const seen = useRef(finished)
  const ready = useRef(onReady)
  ready.current = onReady
  /** Said once per opening, whichever download finishes the models: ours or Settings'. */
  const notified = useRef(false)
  const announce = useCallback((list: ModelStatus[]) => {
    if (notified.current || !list.every((m) => m.state === 'ready')) return
    notified.current = true
    ready.current()
  }, [])
  useEffect(() => {
    if (!open) return
    setOwner(false)
    notified.current = false
    // A stopped or failed run is forgotten; a running one is shown.
    reset()
    void refresh()
  }, [open, refresh, reset])

  useEffect(() => {
    const before = seen.current
    seen.current = finished
    if (!open || finished === before) return
    void refresh().then(announce)
  }, [finished, open, refresh, announce])

  // A download started or finished from Settings while this is open changes the list too.
  useEffect(() => {
    if (!open) return
    return window.engclaw.models.onProgress((e) => {
      if (e.phase === 'ready' || e.phase === 'cancelled' || e.phase === 'error')
        void refresh().then(announce)
      else
        setModels((list) =>
          list.some((m) => m.id === e.id && m.state !== 'downloading')
            ? list.map((m) => (m.id === e.id ? { ...m, state: 'downloading' } : m))
            : list,
        )
    })
  }, [open, refresh, announce])

  // A run that stopped or failed changed what is on disk.
  useEffect(() => {
    if (open && (run === 'failed' || run === 'idle')) void refresh()
  }, [run, open, refresh])

  const missing = models.filter((m) => m.state !== 'ready')
  const rows = queue.length > 0 ? queue : missing
  const totalBytes = rows.reduce((n, m) => n + m.sizeBytes, 0)
  const agg = aggregateProgress(rows, download.progress)
  const problem = run === 'idle' ? spaceProblem(totalBytes, disk) : null
  const downloading = run === 'downloading'
  const freed = freedBytes(missing)
  // Old and new files do not fit together: deleting the old ones is offered, never assumed.
  const offerRemoval =
    (run === 'idle' || (run === 'failed' && error === 'DISK_SPACE')) &&
    removingOldMakesRoom(missing, disk)

  // Every model left is being downloaded from Settings: starting it here would only collide.
  const elsewhere = missing.length > 0 && missing.every((m) => m.state === 'downloading')
  const start = (): void => {
    setOwner(true)
    void download.start(rows)
  }
  const removeOldAndStart = (): void => {
    setOwner(true)
    void download.removeOldAndStart(missing)
  }
  const discard = async (): Promise<void> => {
    await download.cancel()
    onOpenChange(false)
  }

  const removeButton = (
    <Button disabled={removing} data-testid="model-download-remove-old" onClick={removeOldAndStart}>
      {t('models.dl.removeFirst')}
    </Button>
  )

  // The tick of 10 % keeps the live region from announcing every chunk.
  const announced = Math.floor(agg.percent / 10) * 10

  return (
    <Dialog open={open} onOpenChange={(o) => (o || !downloading || !owner) && onOpenChange(o)}>
      <DialogContent data-testid="model-download-dialog">
        <DialogTitle>{t('models.dl.title')}</DialogTitle>
        {rows.length === 0 && run === 'idle' ? (
          <DialogDescription data-testid="model-download-allready">
            {t('models.dl.allReady')}
          </DialogDescription>
        ) : (
          <DialogDescription>{t('models.dl.body')}</DialogDescription>
        )}

        <ul className="space-y-2">
          {rows.map((m) => (
            <li key={m.id} className="text-sm" data-testid={`model-download-row-${m.id}`}>
              <div className="font-medium">{m.name}</div>
              <div className="text-muted-foreground text-xs">
                {t('models.size', { size: formatBytes(m.sizeBytes) })} ·{' '}
                {t('models.license', { license: m.license })}
                {m.updateAvailable && ` · ${t('models.updateAvailable')}`}
              </div>
            </li>
          ))}
        </ul>

        {rows.length > 0 && (
          <p className="text-sm" data-testid="model-download-summary">
            {t('models.dl.total', { size: formatBytes(totalBytes) })}
            {disk && ` · ${t('models.dl.free', { size: formatBytes(disk.freeBytes) })}`}
          </p>
        )}
        {freed > 0 && (
          <p className="text-sm" data-testid="model-download-frees">
            {t('models.dl.frees', { size: formatBytes(freed) })}
          </p>
        )}

        {run !== 'idle' && (
          <div className="space-y-1">
            <Progress
              value={agg.percent}
              aria-label={t('models.dl.progressLabel')}
              data-testid="model-download-progress"
            />
            <div className="text-muted-foreground text-xs">
              {run === 'paused'
                ? t('models.dl.paused')
                : t('models.progress', {
                    received: formatBytes(agg.receivedBytes),
                    total: formatBytes(agg.totalBytes),
                  })}
            </div>
            <p role="status" className="sr-only">
              {downloading ? t('models.dl.announce', { percent: announced }) : ''}
            </p>
          </div>
        )}

        {offerRemoval && (
          <Alert
            className="border-warning bg-warning-soft text-warning-soft-foreground"
            data-testid="model-download-low-disk-update"
          >
            {t('models.dl.lowDiskUpdate')}
          </Alert>
        )}
        {problem && !offerRemoval && (
          <Alert
            variant="error"
            className="border-destructive"
            data-testid="model-download-problem"
          >
            {problem === 'NOT_WRITABLE'
              ? t('models.dl.folderNotWritable', { dir: disk?.dir ?? '' })
              : t('models.error.DISK_SPACE')}
          </Alert>
        )}
        {error && !offerRemoval && (
          <Alert variant="error" className="border-destructive" data-testid="model-download-error">
            {t(`models.error.${error}`)}
          </Alert>
        )}

        <div className="space-y-2">
          <Button
            variant="outline"
            size="sm"
            aria-expanded={advanced}
            aria-controls="model-download-advanced"
            data-testid="model-download-advanced-toggle"
            onClick={() => setAdvanced((a) => !a)}
          >
            {t('models.dl.advanced')}
          </Button>
          {advanced && (
            <div id="model-download-advanced" className="space-y-2 text-sm">
              <p>{t('models.dl.location')}</p>
              <code className="block break-all text-xs" data-testid="model-download-dir">
                {disk?.dir}
              </code>
              <Button
                variant="outline"
                size="sm"
                disabled={downloading}
                data-testid="model-download-choose-folder"
                onClick={() => void folder.choose()}
              >
                {t('models.changeFolder')}
              </Button>
              {folder.error && (
                <Alert
                  variant="error"
                  className="border-destructive"
                  data-testid="model-download-folder-error"
                >
                  {folder.error}
                </Alert>
              )}
              {folder.moved && (
                <p className="text-muted-foreground text-xs" data-testid="model-download-moved">
                  {t('models.dl.notMoved')}
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          {run === 'idle' && rows.length > 0 && (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('models.dl.notNow')}
              </Button>
              {offerRemoval ? (
                removeButton
              ) : (
                <Button
                  disabled={problem !== null || elsewhere}
                  data-testid="model-download-start"
                  onClick={start}
                >
                  {t('models.dl.start', { size: formatBytes(totalBytes) })}
                </Button>
              )}
            </>
          )}
          {run === 'idle' && rows.length === 0 && (
            <Button onClick={() => onOpenChange(false)}>{t('models.dl.close')}</Button>
          )}
          {downloading && (
            <>
              {!owner && (
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  {t('models.dl.close')}
                </Button>
              )}
              <Button variant="outline" data-testid="model-download-pause" onClick={download.pause}>
                {t('models.dl.pause')}
              </Button>
              <Button
                variant="outline"
                data-testid="model-download-cancel"
                onClick={() => void discard()}
              >
                {t('models.cancel')}
              </Button>
            </>
          )}
          {run === 'paused' && (
            <>
              <Button
                variant="outline"
                data-testid="model-download-cancel"
                onClick={() => void discard()}
              >
                {t('models.cancel')}
              </Button>
              <Button data-testid="model-download-resume" onClick={() => void download.resume()}>
                {t('models.dl.resume')}
              </Button>
            </>
          )}
          {run === 'failed' && (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t('models.dl.close')}
              </Button>
              {offerRemoval ? (
                removeButton
              ) : (
                <Button data-testid="model-download-retry" onClick={() => void download.resume()}>
                  {t('practice.retry')}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
