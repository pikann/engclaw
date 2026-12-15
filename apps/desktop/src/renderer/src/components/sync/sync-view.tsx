import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, CloudOff, Loader2 } from 'lucide-react'
import type { SyncRecordingsInfo, SyncStatus, SyncUsageResult } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { LiveRegion } from '@/components/ui/live-region'
import { Switch } from '@/components/ui/switch'
import { formatBytes, formatNumber } from '@/lib/format'
import { ago, lineOf } from './sync-state'

const rows =
  'divide-border border-border bg-card divide-y overflow-hidden rounded-xl border shadow-xs'

function Row({
  label,
  hint,
  labelId,
  children,
}: {
  label: string
  hint?: string
  labelId?: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-56">
        <div id={labelId} className="text-sm font-medium">
          {label}
        </div>
        {hint && <p className="text-muted-foreground mt-0.5 text-xs">{hint}</p>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  )
}

export interface SyncViewProps {
  status: SyncStatus
  usage: SyncUsageResult | null
  recordings: SyncRecordingsInfo | null
  recordingsOn: boolean
  /** The person's choice to sync at all; off pauses it. */
  enabled: boolean
  /** A sync started by the person is running, or a request is on its way. */
  busy: boolean
  /** The time of the screen, for "5 minutes ago". */
  now: number
  onSyncNow: () => void
  onRecordings: (on: boolean) => void
  onEnabled: (on: boolean) => void
}

/**
 * Settings → Account → Sync (ENGC-288): what is going on, in plain words, and the few things a person can do.
 * Every state is a sentence in a live region, never colour alone.
 */
export function SyncView(p: SyncViewProps) {
  const { t, i18n } = useTranslation()
  const line = lineOf(p.status)

  const enableRow = (
    <Row label={t('sync.enable')} labelId="sync-enable-label" hint={t('sync.enableHint')}>
      <Switch
        checked={p.enabled}
        onCheckedChange={p.onEnabled}
        aria-labelledby="sync-enable-label"
        data-testid="sync-enable"
      />
    </Row>
  )

  if (!p.enabled) {
    return (
      <div className="space-y-4" data-testid="sync-paused">
        <div className={rows}>{enableRow}</div>
        <p className="text-muted-foreground text-sm" role="status">
          {t('sync.paused')}
        </p>
      </div>
    )
  }

  if (line.kind === 'off') {
    // Signed in, and sync is joining the account: it starts by itself.
    return (
      <p className="text-muted-foreground text-sm" role="status" data-testid="sync-off">
        {t('sync.starting')}
      </p>
    )
  }

  const icon =
    line.kind === 'syncing' ? (
      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
    ) : line.kind === 'offline' ? (
      <CloudOff aria-hidden="true" className="size-4" />
    ) : line.kind === 'error' ? (
      <AlertTriangle aria-hidden="true" className="size-4" />
    ) : (
      <CheckCircle2 aria-hidden="true" className="text-success size-4" />
    )
  const text =
    line.kind === 'syncing'
      ? t('sync.syncing')
      : line.kind === 'offline'
        ? t('sync.offline')
        : line.kind === 'error'
          ? t(`sync.error.${line.code}`)
          : t('sync.upToDate')
  const last =
    line.kind === 'upToDate' || line.kind === 'offline' || line.kind === 'error'
      ? p.status.lastSyncedAt === null
        ? t('sync.never')
        : t('sync.lastSynced', { time: ago(p.status.lastSyncedAt, p.now, i18n.language) })
      : null
  const u = p.usage?.ok ? p.usage : null

  return (
    <div className="space-y-4" data-testid="sync-on" data-state={line.kind}>
      <div className={rows}>
        {enableRow}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5">
          <div className="min-w-0 flex-1 basis-56 space-y-0.5">
            <LiveRegion className="text-sm font-medium">
              <span data-testid="sync-line" className="flex items-center gap-2">
                {icon}
                <span>{text}</span>
              </span>
            </LiveRegion>
            {last && <p className="text-muted-foreground ps-6 text-xs">{last}</p>}
            {p.status.pending > 0 && (
              <p className="text-muted-foreground ps-6 text-xs" data-testid="sync-pending">
                {t('sync.waiting', { count: p.status.pending })}
              </p>
            )}
            {u && (
              <p className="text-muted-foreground ps-6 text-xs" data-testid="sync-usage">
                {t('sync.usage', {
                  items: formatNumber(u.items),
                  maxItems: formatNumber(u.limits.items),
                  bytes: formatBytes(u.bytes),
                  maxBytes: formatBytes(u.limits.bytes),
                })}
              </p>
            )}
          </div>
          <Button
            variant="outline"
            onClick={p.onSyncNow}
            disabled={p.busy || line.kind === 'syncing'}
            data-testid="sync-now"
          >
            {t('sync.now')}
          </Button>
        </div>
        <Row
          label={t('sync.recordings')}
          labelId="sync-recordings-label"
          hint={t('sync.recordingsHint', { size: formatBytes(p.recordings?.bytes ?? 0) })}
        >
          <Switch
            checked={p.recordingsOn}
            onCheckedChange={p.onRecordings}
            aria-labelledby="sync-recordings-label"
            data-testid="sync-recordings"
          />
        </Row>
      </div>

      <details className="group text-sm" data-testid="sync-what">
        <summary className="focus-visible:ring-ring/50 cursor-pointer rounded-md font-medium outline-none focus-visible:ring-[3px]">
          {t('sync.whatTitle')}
        </summary>
        <div className="mt-2 space-y-1">
          <p className="text-muted-foreground text-xs">{t('sync.what')}</p>
          <p className="text-muted-foreground text-xs">{t('sync.notSynced')}</p>
          <p className="text-muted-foreground text-xs">{t('sync.privacy')}</p>
        </div>
      </details>
    </div>
  )
}
