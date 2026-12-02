import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startOnboarding } from './onboarding'
import { openStore, type Store } from './store'

describe('startOnboarding', () => {
  let dir: string
  let store: Store
  const dbPath = () => join(dir, 'engclaw.db')
  const state = () => store.settings.get().onboarding
  const reopen = () => {
    store.db.close()
    store = openStore(dbPath())
  }
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'engclaw-onboarding-'))
    store = openStore(dbPath())
  })
  afterEach(() => {
    store.db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('gives a new profile the whole flow', () => {
    startOnboarding(store.settings, { existing: false, skip: false })
    expect(state()).toEqual({ flow: 'new', done: false, step: null })
  })

  it('gives a profile already in use the upgrade flow', () => {
    startOnboarding(store.settings, { existing: true, skip: false })
    expect(state()).toEqual({ flow: 'upgrade', done: false, step: null })
  })

  it('keeps the saved step across restarts, although the database now exists', () => {
    startOnboarding(store.settings, { existing: false, skip: false })
    store.settings.update({ onboarding: { flow: 'new', done: false, step: 'models' } })
    reopen()
    startOnboarding(store.settings, { existing: true, skip: false })
    expect(state()).toEqual({ flow: 'new', done: false, step: 'models' })
  })

  it('does not return once done', () => {
    store.settings.update({ onboarding: { flow: 'new', done: true, step: null } })
    reopen()
    startOnboarding(store.settings, { existing: true, skip: false })
    expect(state()?.done).toBe(true)
  })

  it('treats a profile whose data was deleted as already in use', () => {
    store.settings.update({ onboarding: { flow: 'new', done: true, step: null } })
    store.deleteAll()
    expect(state()).toBeNull()
    startOnboarding(store.settings, { existing: true, skip: false })
    expect(state()?.flow).toBe('upgrade')
  })

  it('can be skipped for tests', () => {
    startOnboarding(store.settings, { existing: false, skip: true })
    expect(state()?.done).toBe(true)
  })
})
