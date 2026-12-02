import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  Pause,
  Play,
  WifiOff,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { OnboardingStepId } from '@engclaw/ipc-contract'
import { OnboardingFrame } from '@/components/onboarding/onboarding-frame'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatBytes } from '@/lib/format'
import type { ModelErrorCode } from '@/lib/model-queue'
import { cn } from '@/lib/utils'

export type ModelRowStatus = 'new' | 'installed' | 'update' | 'replace' | 'downloading'

export interface ModelRow {
  id: string
  name: string
  license: string
  sizeBytes: number
  status: ModelRowStatus
}

/** Why the download cannot start, or why it stopped. */
export type ModelsProblem =
  | { kind: 'lowDisk'; neededBytes: number; freeBytes: number }
  /** Old and new files do not fit together, but would after deleting the old ones. */
  | { kind: 'lowDiskUpdate' }
  | { kind: 'unwritable'; dir: string }
  | { kind: 'offline' }
  | { kind: 'error'; code: ModelErrorCode }

export interface ModelsView {
  /** Null while the disk is being looked at. */
  rows: ModelRow[] | null
  phase: 'idle' | 'downloading' | 'paused' | 'failed' | 'ready'
  /** Something installed is outdated, so this is an update. */
  update: boolean
  downloadBytes: number
  freedBytes: number
  disk: { dir: string; freeBytes: number } | null
  progress: { receivedBytes: number; totalBytes: number; percent: number } | null
  problem: ModelsProblem | null
  removing?: boolean
  /** What happened to the last choice of folder. */
  folder?: { error: string | null; moved: boolean }
}

export interface ModelsActions {
  onDownload?: () => void
  onRemoveOld?: () => void
  onPause?: () => void
  onResume?: () => void
  onCancel?: () => void
  onChooseFolder?: () => void
  /** Moves on; downloads carry on. */
  onNext?: () => void
  /** "Skip for now", or "Not now" for someone upgrading. */
  onSkip?: () => void
  onBack?: () => void
}

/** Catalog ids with a short name and a use in the table; others show their catalog name. */
const KNOWN: Record<string, 'phone' | 'asr' | 'voice' | 'asrZh'> = {
  phone: 'phone',
  'stt-en': 'asr',
  'tts-ref': 'voice',
  'asr-zh': 'asrZh',
}

const STATUS_TONE: Record<ModelRowStatus, string> = {
  new: '',
  downloading: '',
  installed: 'bg-success-soft text-success-soft-foreground',
  update: 'border-warning bg-warning-soft text-warning-soft-foreground',
  replace: 'border-warning bg-warning-soft text-warning-soft-foreground',
}

function Tone({
  tone,
  icon: Icon = AlertTriangle,
  testId,
  children,
}: {
  tone: 'warning' | 'error'
  icon?: typeof AlertTriangle
  testId: string
  children: ReactNode
}) {
  return (
    <Alert
      data-testid={testId}
      className={cn(
        'flex gap-2',
        tone === 'warning'
          ? 'border-warning bg-warning-soft text-warning-soft-foreground'
          : 'border-destructive bg-destructive-soft text-destructive-soft-foreground',
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0">{children}</p>
    </Alert>
  )
}

/** The speech model step of setup (approved design, ENGC-200). Presentational. */
export function ModelsStepView({
  view,
  steps,
  upgrade,
  live,
  dir,
  ...actions
}: {
  view: ModelsView
  steps: readonly OnboardingStepId[]
  upgrade?: boolean
  live?: boolean
  dir?: 'ltr' | 'rtl'
} & ModelsActions) {
  const { t } = useTranslation()
  const k = 'screens.onboarding.models'
  const { rows, phase, update, problem, disk, progress } = view
  const busy = phase === 'downloading' || phase === 'paused'
  const size = formatBytes(view.downloadBytes)
  const testId = (id: string) => (live ? id : undefined)
  const blocked = rows === null || problem?.kind === 'lowDisk' || problem?.kind === 'unwritable'

  const skip = (
    <Button variant="outline" data-testid={testId('onboarding-skip')} onClick={actions.onSkip}>
      {t(upgrade ? 'screens.onboarding.notNow' : 'screens.onboarding.skip')}
    </Button>
  )
  const next = (
    <Button data-testid={testId('onboarding-continue')} onClick={actions.onNext}>
      {t('screens.onboarding.continue')}
    </Button>
  )
  const primary =
    problem?.kind === 'lowDiskUpdate' ? (
      <Button
        disabled={view.removing}
        data-testid={testId('onboarding-remove-old')}
        onClick={actions.onRemoveOld}
      >
        <Download />
        {t('models.dl.removeFirst')}
      </Button>
    ) : phase === 'failed' ? (
      <Button data-testid={testId('onboarding-retry')} onClick={actions.onResume}>
        {t('screens.onboarding.retry')}
      </Button>
    ) : (
      <Button
        disabled={blocked}
        data-testid={testId('onboarding-download')}
        onClick={actions.onDownload}
      >
        <Download />
        {t(update ? 'screens.launcher.update' : 'models.dl.start', { size })}
      </Button>
    )
  const footer =
    phase === 'ready' ? (
      next
    ) : busy ? (
      <>
        <Button
          variant="ghost"
          data-testid={testId('onboarding-cancel')}
          onClick={actions.onCancel}
        >
          {t('models.cancel')}
        </Button>
        <Button
          variant="outline"
          data-testid={testId(phase === 'paused' ? 'onboarding-resume' : 'onboarding-pause')}
          onClick={phase === 'paused' ? actions.onResume : actions.onPause}
        >
          {phase === 'paused' ? <Play /> : <Pause />}
          {t(phase === 'paused' ? 'models.dl.resume' : 'models.dl.pause')}
        </Button>
        {next}
      </>
    ) : (
      <>
        {skip}
        {primary}
      </>
    )

  return (
    <OnboardingFrame
      live={live}
      dir={dir}
      steps={steps}
      at="models"
      back={Boolean(actions.onBack)}
      onBack={actions.onBack}
      title={t(update ? `${k}.updateTitle` : `${k}.title`)}
      body={t(update ? `${k}.updateBody` : `${k}.body`)}
      actions={footer}
    >
      {rows === null ? (
        <div className="space-y-2" aria-busy="true">
          <p role="status" className="sr-only">
            {t(`${k}.checking`)}
          </p>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          <div className="bg-card rounded-xl border px-4 py-1 shadow-xs">
            <Table className="w-full text-sm">
              <TableCaption className="sr-only">{t('screens.models.tableCaption')}</TableCaption>
              <TableHeader>
                <TableRow className="text-muted-foreground text-xs">
                  {(['colModel', 'colFor', 'colSize'] as const).map((c) => (
                    <TableHead key={c} scope="col" className="h-auto px-0 py-2 pe-3 text-start">
                      {t(`screens.models.${c}`)}
                    </TableHead>
                  ))}
                  <TableHead scope="col" className="h-auto px-0 py-2 text-end">
                    {t(`${k}.status`)}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((m) => {
                  const known = KNOWN[m.id]
                  return (
                    <TableRow key={m.id} data-testid={testId(`onboarding-model-${m.id}`)}>
                      <TableCell className="px-0 py-2 pe-3 whitespace-normal">
                        <span className="block">
                          {known ? t(`screens.models.name.${known}`) : m.name}
                        </span>
                        <span className="text-muted-foreground block text-xs">{m.license}</span>
                      </TableCell>
                      <TableCell className="text-muted-foreground px-0 py-2 pe-3 whitespace-normal">
                        {known && t(`screens.models.for.${known}`)}
                      </TableCell>
                      <TableCell className="px-0 py-2 pe-3 tabular-nums">
                        {formatBytes(m.sizeBytes)}
                      </TableCell>
                      <TableCell className="px-0 py-2 text-end whitespace-normal">
                        <Badge
                          variant="outline"
                          className={cn('whitespace-normal', STATUS_TONE[m.status])}
                        >
                          {t(`${k}.row.${m.status}`)}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          {update && phase !== 'ready' && view.freedBytes > 0 && (
            <p className="text-sm" data-testid={testId('onboarding-frees')}>
              {t(`${k}.frees`, { download: size, freed: formatBytes(view.freedBytes) })}
            </p>
          )}
          {disk && (
            <div className="text-muted-foreground flex items-start gap-3 text-sm">
              <HardDrive className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p className="flex min-w-0 flex-wrap items-center gap-x-3">
                <span className="font-mono break-all" data-testid={testId('onboarding-models-dir')}>
                  {disk.dir}
                </span>
                <span>{t('models.dl.free', { size: formatBytes(disk.freeBytes) })}</span>
                <Button
                  variant="link"
                  size="xs"
                  className="px-0"
                  disabled={busy}
                  data-testid={testId('onboarding-change-folder')}
                  onClick={actions.onChooseFolder}
                >
                  {t('models.changeFolder')}
                </Button>
              </p>
            </div>
          )}
          {view.folder?.moved && (
            <p className="text-muted-foreground text-xs">{t('models.dl.notMoved')}</p>
          )}
          {view.folder?.error && (
            <Tone tone="error" testId="onboarding-folder-error">
              {view.folder.error}
            </Tone>
          )}
        </>
      )}
      {problem?.kind === 'lowDisk' && (
        <Tone tone="warning" testId="onboarding-low-disk">
          {t('models.dl.folderNoSpace', {
            free: formatBytes(problem.freeBytes),
            needed: formatBytes(problem.neededBytes),
          })}
        </Tone>
      )}
      {problem?.kind === 'lowDiskUpdate' && (
        <Tone tone="warning" testId="onboarding-low-disk-update">
          {t('models.dl.lowDiskUpdate')}
        </Tone>
      )}
      {problem?.kind === 'unwritable' && (
        <Tone tone="error" testId="onboarding-unwritable">
          {t('models.dl.folderNotWritable', { dir: problem.dir })}
        </Tone>
      )}
      {problem?.kind === 'offline' && (
        <Tone tone="error" icon={WifiOff} testId="onboarding-offline">
          {t('screens.models.offline')}
        </Tone>
      )}
      {problem?.kind === 'error' && (
        <Tone tone="error" testId="onboarding-error">
          {t(`models.error.${problem.code}`)}
        </Tone>
      )}
      {progress && (busy || phase === 'failed') && (
        <div className="space-y-1.5">
          <Progress
            value={progress.percent}
            aria-label={t('models.dl.progressLabel')}
            data-testid={testId('onboarding-progress')}
          />
          <p className="text-muted-foreground flex justify-between gap-2 text-xs tabular-nums">
            <span>
              {phase === 'paused'
                ? t('models.dl.paused')
                : t('models.progress', {
                    received: formatBytes(progress.receivedBytes),
                    total: formatBytes(progress.totalBytes),
                  })}
            </span>
            <span>{progress.percent}%</span>
          </p>
          <p role="status" className="sr-only">
            {phase === 'downloading'
              ? t('models.dl.announce', { percent: Math.floor(progress.percent / 10) * 10 })
              : ''}
          </p>
        </div>
      )}
      {busy && <p className="text-muted-foreground text-xs">{t(`${k}.background`)}</p>}
      {phase === 'ready' && (
        <p
          role="status"
          className="bg-success-soft text-success-soft-foreground flex items-center gap-2 rounded-md p-3 text-sm"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          {t(`${k}.ready`)}
        </p>
      )}
    </OnboardingFrame>
  )
}
