import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckCircle2, CloudOff, Loader2 } from 'lucide-react'
import type { SyncRecordingsInfo, SyncStatus, SyncUsageResult } from '@engclaw/ipc-contract'
import { Button } from '@/components/ui/button'
import { LiveRegion } from '@/components/ui/live-region'
import { Switch } from '@/components/ui/switch'
import { formatBytes, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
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
  /** A sync started by the person is running, or a request is on its way. */
  busy: boolean
  /** The time of the screen, for "5 minutes ago". */
  now: number
  onSyncNow: () => void
  onRecordings: (on: boolean) => void
}

/**
 * Settings → Account → Sync (ENGC-288): what is going on, in plain words, and the few things a person can do.
 * Every state is a sentence in a live region, never colour alone.
 */
export function SyncView(p: SyncViewProps) {
  const { t, i18n } = useTranslation()
  const line = lineOf(p.status)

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
        <Row label={t('sync.title')} hint={last ?? undefined}>
          <Button
            variant="outline"
            onClick={p.onSyncNow}
            disabled={p.busy || line.kind === 'syncing'}
            data-testid="sync-now"
          >
            {t('sync.now')}
          </Button>
        </Row>
        <div className="space-y-1 px-4 py-3">
          <LiveRegion className="flex items-start gap-2 text-sm">
            <span data-testid="sync-line" className={cn('flex items-start gap-2')}>
              {icon}
              <span>{text}</span>
            </span>
          </LiveRegion>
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

      <div className="space-y-1 text-sm">
        <h3 className="font-medium">{t('sync.whatTitle')}</h3>
        <p className="text-muted-foreground text-xs">{t('sync.what')}</p>
        <p className="text-muted-foreground text-xs">{t('sync.notSynced')}</p>
        <p className="text-muted-foreground text-xs">{t('sync.privacy')}</p>
      </div>
    </div>
  )
}
