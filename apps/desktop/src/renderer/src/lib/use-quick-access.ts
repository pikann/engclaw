import { useEffect, useState } from 'react'
import type { QuickAccessState } from '@engclaw/ipc-contract'

/** Quick access as the main process has it; null until read. */
export function useQuickAccess(): QuickAccessState | null {
  const [state, setState] = useState<QuickAccessState | null>(null)
  useEffect(() => {
    let live = true
    const off = window.engclaw.quick.onChanged(setState)
    void window.engclaw.quick.state().then((s) => live && setState(s))
    return () => {
      live = false
      off()
    }
  }, [])
  return state
}
