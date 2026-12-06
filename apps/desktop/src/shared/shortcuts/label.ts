import type { ActionDef } from './registry'

const KEY_NAME: Record<string, string> = {
  ' ': 'Space',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
}

const name = (key: string): string => KEY_NAME[key] ?? (key.length === 1 ? key.toUpperCase() : key)

/** How an action's keys are written for people: `Ctrl/⌘ Enter`, `= / +`. */
export function keysLabel(def: ActionDef): string {
  const keys = def.keys.map(name).join(' / ')
  return def.mod ? `Ctrl/⌘ ${keys}` : keys
}

/** The `aria-keyshortcuts` value of an action. */
export function ariaKeys(def: ActionDef): string {
  return def.keys
    .map((k) =>
      def.mod
        ? [`Control+${k === ' ' ? 'Space' : k}`, `Meta+${k === ' ' ? 'Space' : k}`]
        : [k === ' ' ? 'Space' : k],
    )
    .flat()
    .join(' ')
}
