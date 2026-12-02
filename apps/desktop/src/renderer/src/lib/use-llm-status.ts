import { useEffect, useState } from 'react'
import type { LlmProviderStatus } from '@engclaw/ipc-contract'
import { LLM_CHANGED_EVENT } from './llm-events'

/**
 * The configured AI provider, or null while unknown. Re-read when `refreshKey` changes and after
 * Settings changes it.
 */
export function useLlmStatus(refreshKey = ''): LlmProviderStatus | null {
  const [status, setStatus] = useState<LlmProviderStatus | null>(null)
  useEffect(() => {
    let live = true
    const load = () =>
      void window.engclaw.llm
        .status()
        .then((s) => live && setStatus(s))
        .catch(() => undefined)
    load()
    window.addEventListener(LLM_CHANGED_EVENT, load)
    return () => {
      live = false
      window.removeEventListener(LLM_CHANGED_EVENT, load)
    }
  }, [refreshKey])
  return status
}
