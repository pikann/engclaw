/**
 * Every keyboard action of the app in one place (docs/design-shortcuts.md).
 *
 * Step 1 of the rollout keeps today's behaviour: keys are matched on `KeyboardEvent.key` and the
 * defaults are the keys the screens already used. Rebinding will replace `keys` with accelerators.
 */

export type Scope = 'app' | 'shadowing' | 'dictation' | 'translate'

export const SCOPE_LABEL: Record<Scope, string> = {
  app: 'shortcuts.scope.app',
  shadowing: 'shortcuts.scope.shadowing',
  dictation: 'shortcuts.scope.dictation',
  translate: 'shortcuts.scope.translate',
}

export interface ActionDef {
  id: string
  scope: Scope
  /** `KeyboardEvent.key` values, compared lowercase. */
  keys: readonly string[]
  /** Needs Ctrl (or ⌘); without it the key must be pressed bare. Shift is ignored. */
  mod: boolean
  /** i18n key of the action's name. */
  label: string
  /** A bare Space must leave a focused button or link to click it. */
  yieldToButton?: boolean
}

const bare = (
  id: string,
  scope: Scope,
  keys: string[],
  extra: Partial<ActionDef> = {},
): ActionDef => ({
  id,
  scope,
  keys,
  mod: false,
  label: `shortcuts.action.${id}`,
  ...extra,
})
const mod = (id: string, scope: Scope, keys: string[]): ActionDef => ({
  id,
  scope,
  keys,
  mod: true,
  label: `shortcuts.action.${id}`,
})

export const ACTIONS = [
  // Shadowing: bare keys, ignored while typing.
  bare('shadow.toggle', 'shadowing', [' '], { yieldToButton: true }),
  bare('shadow.back', 'shadowing', ['ArrowLeft']),
  bare('shadow.next', 'shadowing', ['ArrowRight']),
  bare('shadow.replay', 'shadowing', ['r']),
  bare('shadow.speedDown', 'shadowing', ['[']),
  bare('shadow.speedUp', 'shadowing', [']']),
  bare('shadow.repeatDown', 'shadowing', ['-']),
  bare('shadow.repeatUp', 'shadowing', ['=', '+']),
  bare('shadow.autoDown', 'shadowing', [',']),
  bare('shadow.autoUp', 'shadowing', ['.']),
  bare('shadow.rail', 'shadowing', ['t']),
  bare('shadow.record', 'shadowing', ['m']),
  bare('shadow.ipa', 'shadowing', ['i']),
  bare('shadow.prosody', 'shadowing', ['p']),
  // Dictation: modified keys, live while typing in a blank.
  mod('dictation.back', 'dictation', ['ArrowLeft']),
  mod('dictation.next', 'dictation', ['ArrowRight']),
  mod('dictation.replay', 'dictation', ['r']),
  mod('dictation.toggle', 'dictation', [' ']),
  mod('dictation.check', 'dictation', ['Enter']),
  mod('dictation.cycleRepeat', 'dictation', ['l']),
  // Dictation, bare: live only while no field has the focus (Space also moves on from a blank).
  bare('dictation.backKey', 'dictation', ['ArrowLeft']),
  bare('dictation.nextKey', 'dictation', ['ArrowRight']),
  bare('dictation.replayKey', 'dictation', ['r']),
  bare('dictation.enter', 'dictation', ['Enter'], { yieldToButton: true }),
  bare('dictation.nextBlank', 'dictation', [' '], { yieldToButton: true }),
  // Translate.
  mod('translate.run', 'translate', ['Enter']),
  mod('translate.analyze', 'translate', ['i']),
  // App-wide.
  bare('app.shortcuts', 'app', ['?']),
  mod('app.shortcutsMod', 'app', ['/']),
] as const satisfies readonly ActionDef[]

export type ActionId = (typeof ACTIONS)[number]['id']

export const actionsIn = (scope: Scope): ActionDef[] => ACTIONS.filter((a) => a.scope === scope)
