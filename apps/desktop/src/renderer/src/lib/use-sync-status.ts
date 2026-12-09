import { useEffect, useState } from 'react'
import type { SyncStatus } from '@engclaw/ipc-contract'

/** The cloud sync status, live. Null until the first answer. */
export function useSyncStatus(): SyncStatus | null {
  const [status, setStatus] = useState<SyncStatus | null>(null)
  useEffect(() => {
    let live = true
    void window.engclaw.sync.status().then((s) => live && setStatus(s))
    const off = window.engclaw.sync.onChanged((s) => live && setStatus(s))
    return () => {
      live = false
      off()
    }
  }, [])
  return status
}
