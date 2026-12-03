/**
 * Which dictionaries are in use for one learning language, in what order, and which is the
 * default. Pure rules: at least one dictionary is always in use and exactly one of them is default.
 */
export interface RegistryState {
  order: string[]
  disabled: string[]
  defaultId: string | null
}

export interface RegisteredDictionary {
  id: string
  enabled: boolean
  isDefault: boolean
}

export const EMPTY_REGISTRY: RegistryState = { order: [], disabled: [], defaultId: null }

/**
 * The stored choices applied to what is installed now. `installed` lists the built-in dictionary
 * first; one not seen before goes to the end, in use.
 */
export function resolveRegistry(state: RegistryState, installed: string[]): RegisteredDictionary[] {
  const known = new Set(installed)
  const stored = [...new Set(state.order)].filter((id) => known.has(id))
  const order = [...stored, ...installed.filter((id) => !stored.includes(id))]
  const disabled = new Set(state.disabled.filter((id) => known.has(id)))
  if (order.length && order.every((id) => disabled.has(id))) disabled.delete(installed[0]!)
  const preferred = state.defaultId
  const defaultId =
    preferred && known.has(preferred) && !disabled.has(preferred)
      ? preferred
      : order.find((id) => !disabled.has(id))
  return order.map((id) => ({ id, enabled: !disabled.has(id), isDefault: id === defaultId }))
}

const stateOf = (list: RegisteredDictionary[]): RegistryState => ({
  order: list.map((d) => d.id),
  disabled: list.filter((d) => !d.enabled).map((d) => d.id),
  defaultId: list.find((d) => d.isDefault)?.id ?? null,
})

/** The next dictionary in use after `id`, wrapping round. */
function successor(list: RegisteredDictionary[], id: string): string | null {
  const at = list.findIndex((d) => d.id === id)
  const rest = [...list.slice(at + 1), ...list.slice(0, at)]
  return rest.find((d) => d.enabled)?.id ?? null
}

export type RegistryChange =
  { action: 'enable' | 'disable' | 'default'; id: string } | { action: 'order'; ids: string[] }

/** Returns the new state; a change that would leave nothing in use, or names nothing, is ignored. */
export function changeRegistry(
  state: RegistryState,
  installed: string[],
  change: RegistryChange,
): RegistryState {
  const list = resolveRegistry(state, installed)
  const current = stateOf(list)
  if (change.action === 'order') {
    const listed = [...new Set(change.ids)].filter((id) => current.order.includes(id))
    return { ...current, order: [...listed, ...current.order.filter((id) => !listed.includes(id))] }
  }
  const target = list.find((d) => d.id === change.id)
  if (!target) return current
  const enabled = current.disabled.filter((id) => id !== target.id)
  if (change.action === 'enable') return { ...current, disabled: enabled }
  if (change.action === 'default') return { ...current, disabled: enabled, defaultId: target.id }
  if (!target.enabled) return current
  const next = successor(list, target.id)
  if (!next) return current
  return {
    ...current,
    disabled: [...current.disabled, target.id],
    defaultId: target.isDefault ? next : current.defaultId,
  }
}

/** Forgets an uninstalled dictionary, passing the default on first. */
export function forgetDictionary(
  state: RegistryState,
  installed: string[],
  id: string,
): RegistryState {
  const list = resolveRegistry(state, installed)
  const current = stateOf(list)
  const wasDefault = current.defaultId === id
  return {
    order: current.order.filter((other) => other !== id),
    disabled: current.disabled.filter((other) => other !== id),
    defaultId: wasDefault ? successor(list, id) : current.defaultId,
  }
}
