import { useCallback, useEffect, useState } from 'react'
import type { EngclawStatus } from '@engclaw/ipc-contract'
import { LLM_CHANGED_EVENT, notifyLlmChanged } from '@/lib/llm-events'

/** The plan is fetched again at most this often, whatever asks for it. */
const REFRESH_MIN_MS = 15_000
/** And this often while the window is in use, because AI features used here spend the allowance. */
const REFRESH_EVERY_MS = 5 * 60_000
let lastRefresh = 0

/** Fetches the plan and its use again for a signed-in account, and tells the views. */
export function refreshPlan(): void {
  if (Date.now() - lastRefresh < REFRESH_MIN_MS) return
  lastRefresh = Date.now()
  void window.engclaw.engclaw.status().then((s) => {
    if (s.state !== 'signed-in') return
    void window.engclaw.engclaw.refresh().then(() => notifyLlmChanged())
  })
}

/**
 * The Engclaw account (state, plan, token use), live: read again when someone signs in or out, when the window
 * regains focus (a purchase or a plan change is made on the website) and every few minutes while it has it.
 * `setStatus` takes the answer of an action the caller ran, and tells the other views.
 */
export function useEngclawStatus(): [EngclawStatus | null, (s: EngclawStatus) => void] {
  const [status, setStatus] = useState<EngclawStatus | null>(null)
  useEffect(() => {
    let live = true
    const read = (): void => void window.engclaw.engclaw.status().then((s) => live && setStatus(s))
    read()
    const timer = setInterval(() => {
      if (document.hasFocus()) refreshPlan()
    }, REFRESH_EVERY_MS)
    window.addEventListener(LLM_CHANGED_EVENT, read)
    window.addEventListener('focus', refreshPlan)
    return () => {
      live = false
      window.removeEventListener(LLM_CHANGED_EVENT, read)
      window.removeEventListener('focus', refreshPlan)
      clearInterval(timer)
    }
  }, [])
  const set = useCallback((s: EngclawStatus) => {
    setStatus(s)
    notifyLlmChanged()
  }, [])
  return [status, set]
}
