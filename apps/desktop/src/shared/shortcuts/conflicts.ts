import type { ActionDef, Scope } from './registry'
import { ACTIONS } from './registry'

/** Scopes that can be live at the same time; the same key in two of them is a conflict. */
const COEXIST: ReadonlyArray<readonly [Scope, Scope]> = [
  ['app', 'shadowing'],
  ['app', 'dictation'],
  ['app', 'translate'],
]

const overlap = (a: Scope, b: Scope): boolean =>
  a === b || COEXIST.some(([x, y]) => (x === a && y === b) || (x === b && y === a))

const sameKey = (a: ActionDef, b: ActionDef): boolean =>
  a.mod === b.mod && a.keys.some((k) => b.keys.some((j) => k.toLowerCase() === j.toLowerCase()))

/** Pairs of actions that would fire on the same key press. */
export function findConflicts(defs: readonly ActionDef[] = ACTIONS): Array<[string, string]> {
  const out: Array<[string, string]> = []
  defs.forEach((a, i) => {
    for (const b of defs.slice(i + 1)) {
      if (overlap(a.scope, b.scope) && sameKey(a, b)) out.push([a.id, b.id])
    }
  })
  return out
}
