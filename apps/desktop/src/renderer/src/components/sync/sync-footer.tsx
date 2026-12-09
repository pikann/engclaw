import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { SyncStatus } from '@engclaw/ipc-contract'
import { cn } from '@/lib/utils'

/** The footer's sync segment: one short phrase and a dot. Nothing while signed out; a problem links to Settings. */
export function SyncFooterStatus({ sync, linked }: { sync: SyncStatus | null; linked?: boolean }) {
  const { t } = useTranslation()
  if (!sync || sync.state === 'off') return null
  const key =
    sync.state === 'syncing'
      ? 'sync.syncing'
      : sync.state === 'offline'
        ? 'sync.footer.offline'
        : sync.state === 'error'
          ? 'sync.footer.error'
          : 'sync.footer.ok'
  return (
    <span className="flex items-center gap-1.5" data-testid="footer-sync" data-state={sync.state}>
      <span
        aria-hidden="true"
        className={cn(
          'size-2 rounded-full',
          sync.state === 'idle'
            ? 'bg-success'
            : sync.state === 'syncing'
              ? 'bg-primary'
              : 'bg-warning',
        )}
      />
      {sync.state === 'error' && linked ? (
        <Link to="/settings?tab=account" className="underline-offset-2 hover:underline">
          {t(key)}
        </Link>
      ) : (
        t(key)
      )}
    </span>
  )
}
