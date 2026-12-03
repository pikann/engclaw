/** Rules for the global shortcut, shared by the settings screen and the main process. */

export const DEFAULT_SHORTCUT = 'Alt+Shift+T'

export type ShortcutCheck = 'ok' | 'invalid' | 'reserved'

const MODIFIERS = ['Control', 'Command', 'Alt', 'Shift', 'Super']
const KEY = /^([A-Z0-9]|F([1-9]|1\d|2[0-4])|Space|Tab|Escape|Delete|Up|Down|Left|Right)$/

const EDITING = ['C', 'V', 'X', 'A', 'Z']
/**
 * The system and basic editing own these. macOS reports success when one is registered, so they
 * have to be refused here (ENGC-224).
 */
const RESERVED: Record<'darwin' | 'other', string[]> = {
  darwin: [
    'Command+Space',
    'Command+Tab',
    'Command+Q',
    'Command+W',
    'Command+H',
    'Command+M',
    'Command+Shift+3',
    'Command+Shift+4',
    'Command+Shift+5',
    'Command+Control+Q',
    'Command+Alt+Escape',
    ...EDITING.map((k) => `Command+${k}`),
  ],
  other: [
    'Alt+Tab',
    'Alt+F4',
    'Control+Alt+Delete',
    'Super+L',
    ...EDITING.map((k) => `Control+${k}`),
  ],
}

const canonical = (accelerator: string): string => accelerator.split('+').sort().join('+')

export function checkShortcut(accelerator: string, platform: string): ShortcutCheck {
  const parts = accelerator.split('+')
  const keys = parts.filter((p) => !MODIFIERS.includes(p))
  // Shift alone is just typing a capital letter.
  const modified = parts.some((p) => MODIFIERS.includes(p) && p !== 'Shift')
  if (!modified || keys.length !== 1 || !KEY.test(keys[0]!)) return 'invalid'
  const reserved = RESERVED[platform === 'darwin' ? 'darwin' : 'other']
  return reserved.some((r) => canonical(r) === canonical(accelerator)) ? 'reserved' : 'ok'
}

export interface Pressed {
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  /** Physical key (`KeyT`): `key` would change with Option on macOS. */
  code: string
}

/** The accelerator for a key press, or null while only modifiers are held. */
export function acceleratorFrom(e: Pressed, platform: string): string | null {
  const key =
    /^Key([A-Z])$/.exec(e.code)?.[1] ??
    /^Digit(\d)$/.exec(e.code)?.[1] ??
    /^Arrow(Up|Down|Left|Right)$/.exec(e.code)?.[1] ??
    (KEY.test(e.code) ? e.code : null)
  if (!key) return null
  return [
    e.metaKey && (platform === 'darwin' ? 'Command' : 'Super'),
    e.ctrlKey && 'Control',
    e.altKey && 'Alt',
    e.shiftKey && 'Shift',
    key,
  ]
    .filter(Boolean)
    .join('+')
}

/** How a shortcut is written for people. */
export function shortcutLabel(accelerator: string, platform: string): string {
  if (platform !== 'darwin') return accelerator.replace('Control', 'Ctrl').replace('Super', 'Win')
  const symbols: Record<string, string> = { Command: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧' }
  return accelerator
    .split('+')
    .map((p) => symbols[p] ?? p)
    .join('')
}
