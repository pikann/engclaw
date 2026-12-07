import { describe, expect, it } from 'vitest'
import { findConflicts } from './conflicts'
import { shouldIgnore, type TargetLike } from './guards'
import { ACTIONS, actionsIn } from './registry'
import { resolve, type KeyLike } from './resolve'

const press = (key: string, over: Partial<KeyLike> = {}): KeyLike => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...over,
})
const id = (scopes: Parameters<typeof resolve>[0], e: KeyLike) => resolve(scopes, e)?.id ?? null

describe('registry', () => {
  it('has unique ids', () => {
    expect(new Set(ACTIONS.map((a) => a.id)).size).toBe(ACTIONS.length)
  })
  it('has no conflicting defaults', () => {
    expect(findConflicts()).toEqual([])
  })
  it('flags a clash between overlapping scopes', () => {
    const defs = [
      { id: 'a', scope: 'app', keys: ['x'], mod: false, label: 'a' },
      { id: 'b', scope: 'shadowing', keys: ['X'], mod: false, label: 'b' },
      { id: 'c', scope: 'dictation', keys: ['x'], mod: false, label: 'c' },
    ] as const
    expect(findConflicts(defs)).toEqual([
      ['a', 'b'],
      ['a', 'c'],
    ])
  })
  it('lists a scope', () => {
    expect(actionsIn('translate').map((a) => a.id)).toEqual(['translate.run', 'translate.analyze'])
  })
})

describe('shadowing keys (unchanged)', () => {
  const s = ['shadowing'] as const
  it.each([
    [' ', 'shadow.toggle'],
    ['ArrowLeft', 'shadow.back'],
    ['ArrowRight', 'shadow.next'],
    ['r', 'shadow.replay'],
    ['R', 'shadow.replay'],
    ['[', 'shadow.speedDown'],
    [']', 'shadow.speedUp'],
    ['-', 'shadow.repeatDown'],
    ['=', 'shadow.repeatUp'],
    ['+', 'shadow.repeatUp'],
    [',', 'shadow.autoDown'],
    ['.', 'shadow.autoUp'],
    ['t', 'shadow.rail'],
    ['m', 'shadow.record'],
    ['i', 'shadow.ipa'],
    ['p', 'shadow.prosody'],
  ])('%s -> %s', (key, action) => {
    expect(id(s, press(key))).toBe(action)
  })
  it('ignores unknown keys and any modifier', () => {
    expect(id(s, press('z'))).toBeNull()
    expect(id(s, press('r', { ctrlKey: true }))).toBeNull()
    expect(id(s, press('r', { metaKey: true }))).toBeNull()
    expect(id(s, press('r', { altKey: true }))).toBeNull()
  })
})

describe('dictation keys (unchanged)', () => {
  const d = ['dictation'] as const
  it.each([
    ['ArrowLeft', 'dictation.back'],
    ['ArrowRight', 'dictation.next'],
    ['r', 'dictation.replay'],
    [' ', 'dictation.toggle'],
    ['Enter', 'dictation.check'],
    ['l', 'dictation.cycleRepeat'],
  ])('Ctrl+%s -> %s', (key, action) => {
    expect(id(d, press(key, { ctrlKey: true }))).toBe(action)
    expect(id(d, press(key, { metaKey: true }))).toBe(action)
  })
  it('ignores unknown bare keys and Alt combinations', () => {
    expect(id(d, press('z'))).toBeNull()
    expect(id(d, press('r', { ctrlKey: true, altKey: true }))).toBeNull()
  })
})

describe('dictation bare keys', () => {
  const d = ['dictation'] as const
  it.each([
    ['ArrowRight', 'dictation.nextKey'],
    ['ArrowLeft', 'dictation.backKey'],
    ['r', 'dictation.replayKey'],
    [' ', 'dictation.nextBlank'],
    ['Enter', 'dictation.enter'],
  ])('%s -> %s', (key, action) => {
    expect(id(d, press(key))).toBe(action)
  })
  it('keeps the Ctrl/⌘ keys, so typing in a blank can still navigate', () => {
    expect(id(d, press('ArrowRight', { ctrlKey: true }))).toBe('dictation.next')
    expect(id(d, press(' ', { metaKey: true }))).toBe('dictation.toggle')
  })
  it('is ignored while a blank has the focus, and Space leaves a focused button alone', () => {
    const def = (a: string) => ACTIONS.find((x) => x.id === a)!
    const el = (m: string): TargetLike => ({ closest: (sel) => (sel.includes(m) ? {} : null) })
    expect(shouldIgnore(def('dictation.nextKey'), el('input'))).toBe(true)
    expect(shouldIgnore(def('dictation.nextBlank'), el('button'))).toBe(true)
    expect(shouldIgnore(def('dictation.nextKey'), el('button'))).toBe(false)
  })
})

describe('read-only blanks', () => {
  it('do not own the keyboard once the sentence is checked', () => {
    const asked: string[] = []
    const target: TargetLike = { closest: (sel) => (asked.push(sel), null) }
    shouldIgnore(
      ACTIONS.find((a) => a.id === 'dictation.nextKey')!,
      target,
    )
    expect(asked.some((s) => s.includes('input:not([readonly])'))).toBe(true)
    expect(asked.some((s) => /(^|, )input,/.test(s))).toBe(false)
  })
})

describe('words', () => {
  it('are not buttons that keep Space and Enter, so the dictionary opens by mouse only', () => {
    const asked: string[] = []
    const target: TargetLike = { closest: (sel) => (asked.push(sel), null) }
    for (const a of ['dictation.enter', 'dictation.nextBlank', 'shadow.toggle'])
      shouldIgnore(
        ACTIONS.find((x) => x.id === a)!,
        target,
      )
    const buttons = asked.filter((s) => s.includes('button'))
    expect(buttons).toHaveLength(3)
    expect(buttons.every((s) => s.includes(':not([data-slot="clickable-word"])'))).toBe(true)
  })
})

describe('scopes', () => {
  it('translate runs on Ctrl/⌘+Enter only', () => {
    expect(id(['translate'], press('Enter', { ctrlKey: true }))).toBe('translate.run')
    expect(id(['translate'], press('Enter'))).toBeNull()
    expect(id(['translate'], press('i', { metaKey: true }))).toBe('translate.analyze')
    expect(id(['translate'], press('i'))).toBeNull()
  })
  it('the cheat sheet opens with ? or Ctrl/⌘+/', () => {
    expect(id(['dictation', 'app'], press('?'))).toBe('app.shortcuts')
    expect(id(['dictation', 'app'], press('/', { metaKey: true }))).toBe('app.shortcutsMod')
  })
  it('the innermost scope wins', () => {
    const defs = [
      { id: 'in', scope: 'dictation', keys: ['x'], mod: false, label: '' },
      { id: 'out', scope: 'shadowing', keys: ['x'], mod: false, label: '' },
    ] as const
    expect(resolve(['dictation', 'shadowing'], press('x'), defs)?.id).toBe('in')
    expect(resolve(['shadowing', 'dictation'], press('x'), defs)?.id).toBe('out')
  })
})

describe('guards', () => {
  const el = (matching: string[]): TargetLike => ({
    closest: (sel) => (matching.some((m) => sel.includes(m)) ? {} : null),
  })
  const def = (key: string) => ACTIONS.find((a) => a.id === key)!
  it('lets everything through with no target', () => {
    expect(shouldIgnore(def('shadow.rail'), null)).toBe(false)
  })
  it('stops all keys inside a dialog', () => {
    expect(shouldIgnore(def('dictation.check'), el(['[role="dialog"]']))).toBe(true)
  })
  it('keeps bare keys out of fields but not modified keys', () => {
    expect(shouldIgnore(def('shadow.rail'), el(['textarea']))).toBe(true)
    expect(shouldIgnore(def('dictation.check'), el(['textarea']))).toBe(false)
  })
  it('leaves Space on a button to the button', () => {
    expect(shouldIgnore(def('shadow.toggle'), el(['button']))).toBe(true)
    expect(shouldIgnore(def('shadow.replay'), el(['button']))).toBe(false)
    expect(shouldIgnore(def('dictation.toggle'), el(['button']))).toBe(false)
  })
})
