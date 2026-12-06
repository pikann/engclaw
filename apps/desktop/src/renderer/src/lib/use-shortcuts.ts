import { useEffect, useRef } from 'react'
import { shouldIgnore } from '../../../shared/shortcuts/guards'
import type { ActionId, Scope } from '../../../shared/shortcuts/registry'
import { resolve } from '../../../shared/shortcuts/resolve'

/** Return `true` to claim the key (`preventDefault`); `false` or nothing leaves it to the page. */
export type ShortcutHandlers = Partial<Record<ActionId, () => boolean | void>>

/**
 * The window-level keyboard of a screen. `scopes` run innermost first. Dialogs, typing fields and
 * focused buttons are handled once here, by the registry's rules, instead of in each screen.
 */
export function useShortcuts(scopes: readonly Scope[], handlers: ShortcutHandlers): void {
  const latest = useRef({ scopes, handlers })
  latest.current = { scopes, handlers }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A field that already used the key (Enter on the last blank checks) has had its say; React
      // flushes that update before the event reaches the window, so the key must not run twice.
      if (e.isComposing || e.defaultPrevented) return
      // Holding Enter must not check and then race through the sentences.
      if (e.repeat && e.key === 'Enter') return
      const def = resolve(latest.current.scopes, e)
      if (!def) return
      if (shouldIgnore(def, e.target as HTMLElement | null)) return
      const run = latest.current.handlers[def.id as ActionId]
      if (run?.() === true) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
