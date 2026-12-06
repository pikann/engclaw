import type { ActionDef } from './registry'

/** The element parts of an event target the guards look at. */
export interface TargetLike {
  closest(selector: string): unknown
}

/** Read-only fields (a checked blank) cannot be typed in, so they do not own the keyboard. */
const TYPING =
  'input:not([readonly]), textarea:not([readonly]), select, [contenteditable], [role="radiogroup"]'

/**
 * Buttons that keep Space and Enter. Words (`ClickableWord`) are not among them: the dictionary
 * opens by mouse only, so a word with the cursor on it still gets the screen's keys.
 */
const KEEPS_KEYS = 'button:not([data-slot="clickable-word"]), a'

/**
 * Whether a matched key must be left alone: dialogs own the keyboard, bare keys are typing while a
 * field is focused, and Space on a button is the button's click.
 */
export function shouldIgnore(def: ActionDef, target: TargetLike | null): boolean {
  if (!target) return false
  if (target.closest('[role="dialog"]')) return true
  if (!def.mod && target.closest(TYPING)) return true
  if (def.yieldToButton && !def.mod && target.closest(KEEPS_KEYS)) return true
  return false
}
