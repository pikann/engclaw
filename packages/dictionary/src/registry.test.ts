import { describe, expect, it } from 'vitest'
import { EMPTY_REGISTRY, changeRegistry, forgetDictionary, resolveRegistry } from './registry'

const IDS = ['builtin-en', 'a', 'b']
const view = (state = EMPTY_REGISTRY, ids = IDS) =>
  resolveRegistry(state, ids).map(
    (d) => `${d.id}${d.enabled ? '' : ':off'}${d.isDefault ? '*' : ''}`,
  )

describe('dictionary registry', () => {
  it('starts with everything in use and the built-in dictionary as default', () => {
    expect(view()).toEqual(['builtin-en*', 'a', 'b'])
  })

  it('keeps the stored order and adds new dictionaries at the end', () => {
    const state = changeRegistry(EMPTY_REGISTRY, ['builtin-en', 'a'], {
      action: 'order',
      ids: ['a', 'builtin-en'],
    })
    expect(view(state)).toEqual(['a', 'builtin-en*', 'b'])
  })

  it('makes a dictionary the default and turns it on', () => {
    let state = changeRegistry(EMPTY_REGISTRY, IDS, { action: 'disable', id: 'b' })
    state = changeRegistry(state, IDS, { action: 'default', id: 'b' })
    expect(view(state)).toEqual(['builtin-en', 'a', 'b*'])
  })

  it('passes the default to the next dictionary in use, wrapping round', () => {
    let state = changeRegistry(EMPTY_REGISTRY, IDS, { action: 'default', id: 'b' })
    state = changeRegistry(state, IDS, { action: 'disable', id: 'b' })
    expect(view(state)).toEqual(['builtin-en*', 'a', 'b:off'])
  })

  it('refuses to switch off the last dictionary in use', () => {
    let state = changeRegistry(EMPTY_REGISTRY, IDS, { action: 'disable', id: 'builtin-en' })
    state = changeRegistry(state, IDS, { action: 'disable', id: 'a' })
    state = changeRegistry(state, IDS, { action: 'disable', id: 'b' })
    expect(view(state)).toEqual(['builtin-en:off', 'a:off', 'b*'])
  })

  it('passes the default on when the default is removed', () => {
    const state = changeRegistry(EMPTY_REGISTRY, IDS, { action: 'default', id: 'a' })
    expect(view(forgetDictionary(state, IDS, 'a'), ['builtin-en', 'b'])).toEqual([
      'builtin-en',
      'b*',
    ])
  })

  it('turns the built-in dictionary back on when the others have vanished', () => {
    const state = { order: IDS, disabled: ['builtin-en'], defaultId: 'a' }
    expect(view(state, ['builtin-en'])).toEqual(['builtin-en*'])
  })

  it('ignores a change that names an unknown dictionary', () => {
    expect(view(changeRegistry(EMPTY_REGISTRY, IDS, { action: 'default', id: 'nope' }))).toEqual(
      view(),
    )
  })
})
