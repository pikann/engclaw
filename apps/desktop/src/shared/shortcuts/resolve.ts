import { ACTIONS, type ActionDef, type ActionId, type Scope } from './registry'

export interface KeyLike {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

const norm = (k: string): string => k.toLowerCase()

/** Whether `e` is exactly this action's key combination. */
export function matches(def: ActionDef, e: KeyLike): boolean {
  if (e.altKey) return false
  const modified = e.ctrlKey || e.metaKey
  if (def.mod !== modified) return false
  return def.keys.some((k) => norm(k) === norm(e.key))
}

/**
 * The action for a key press. `scopes` run from the innermost out: the first scope with a match
 * wins, so a dictation key beats a shadowing key on the same combination.
 */
export function resolve(
  scopes: readonly Scope[],
  e: KeyLike,
  defs: readonly ActionDef[] = ACTIONS,
): ActionDef | null {
  for (const scope of scopes) {
    const hit = defs.find((d) => d.scope === scope && matches(d, e))
    if (hit) return hit
  }
  return null
}

export const isAction = (def: ActionDef | null, id: ActionId): boolean => def?.id === id
