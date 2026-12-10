import { useCallback, useEffect, useState } from 'react'
import type { EngclawStatus } from '@engclaw/ipc-contract'
import { LLM_CHANGED_EVENT, notifyLlmChanged } from '@/lib/llm-events'

/** Coming back to the window re-reads the plan at most this often. */
const REFRESH_MIN_MS = 15_000
let lastRefresh = 0

/**
 * The Engclaw account (state, plan, token use), live: read again when someone signs in or out, and when the
 * window regains focus, because a purchase or a plan change is made on the website.
 * `setStatus` takes the answer of an action the caller ran, and tells the other views.
 */
export function useEngclawStatus(): [EngclawStatus | null, (s: EngclawStatus) => void] {
  const [status, setStatus] = useState<EngclawStatus | null>(null)
  useEffect(() => {
    let live = true
    const read = (): void => void window.engclaw.engclaw.status().then((s) => live && setStatus(s))
    read()
    const onFocus = (): void => {
      if (Date.now() - lastRefresh < REFRESH_MIN_MS) return
      lastRefresh = Date.now()
      void window.engclaw.engclaw.status().then((s) => {
        if (s.state !== 'signed-in') return
        void window.engclaw.engclaw.refresh().then(() => notifyLlmChanged())
      })
    }
    window.addEventListener(LLM_CHANGED_EVENT, read)
    window.addEventListener('focus', onFocus)
    return () => {
      live = false
      window.removeEventListener(LLM_CHANGED_EVENT, read)
      window.removeEventListener('focus', onFocus)
    }
  }, [])
  const set = useCallback((s: EngclawStatus) => {
    setStatus(s)
    notifyLlmChanged()
  }, [])
  return [status, set]
}
