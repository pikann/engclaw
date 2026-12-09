import type { SyncStatus } from '@engclaw/ipc-contract'

/** What the status line shows, from the engine's status. */
export type SyncLine =
  | { kind: 'off' }
  | { kind: 'syncing' }
  | { kind: 'offline' }
  | { kind: 'error'; code: NonNullable<SyncStatus['error']> }
  | { kind: 'upToDate'; lastSyncedAt: number | null }

export function lineOf(status: SyncStatus): SyncLine {
  if (status.state === 'off') return { kind: 'off' }
  if (status.state === 'syncing') return { kind: 'syncing' }
  if (status.state === 'offline') return { kind: 'offline' }
  if (status.state === 'error' && status.error) return { kind: 'error', code: status.error }
  return { kind: 'upToDate', lastSyncedAt: status.lastSyncedAt }
}

/** "5 minutes ago", "yesterday": in the language of the app. */
export function ago(then: number, now: number, locale: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const seconds = Math.round((then - now) / 1000)
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86_400],
    ['hour', 3600],
    ['minute', 60],
  ]
  for (const [unit, size] of steps)
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
  return rtf.format(0, 'second')
}
