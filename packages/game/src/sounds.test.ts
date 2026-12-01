import { describe, expect, it } from 'vitest'
import { nextSound, previousSound, SOUND_LANDS, soundState, SOUNDS } from './sounds'

describe('IPA learning', () => {
  it('has one chapter per sound, with unique ids, symbols and scorer phones', () => {
    expect(SOUNDS).toHaveLength(39)
    for (const key of ['id', 'ipa', 'phone'] as const)
      expect(new Set(SOUNDS.map((s) => s[key])).size, key).toBe(SOUNDS.length)
  })

  it('gives every sound five words, ear-training pairs and a sentence', () => {
    for (const s of SOUNDS) {
      expect(s.words, s.id).toHaveLength(5)
      expect(new Set(s.words).size, s.id).toBe(5)
      expect(s.pairs.length, s.id).toBeGreaterThanOrEqual(3)
      expect(s.sentence, s.id).toMatch(/\.$|\?$/)
    }
  })

  it('opens the first sound of every island', () => {
    for (const land of SOUND_LANDS) {
      expect(soundState(land.sounds[0]!.id, new Set())).toBe('current')
      expect(soundState(land.sounds[1]!.id, new Set())).toBe('locked')
    }
  })

  it('opens the next sound of an island when the one before is passed', () => {
    const passed = new Set(['p'])
    expect(soundState('p', passed)).toBe('passed')
    expect(soundState('b', passed)).toBe('current')
    expect(soundState('t', passed)).toBe('locked')
    expect(soundState('f', passed)).toBe('current')
    expect(previousSound('b')?.id).toBe('p')
    expect(previousSound('p')).toBeNull()
  })

  it('keeps an imported sound open even if the one before it is not passed', () => {
    expect(soundState('t', new Set(['t']))).toBe('passed')
    expect(soundState('d', new Set(['t']))).toBe('current')
  })

  it('does not know sounds that do not exist', () => {
    expect(soundState('nope', new Set())).toBe('locked')
  })

  it('suggests the next unpassed sound, wrapping at the end of the world', () => {
    expect(nextSound(new Set())?.id).toBe('p')
    expect(nextSound(new Set(['p']), 'p')?.id).toBe('b')
    const last = SOUNDS.at(-1)!.id
    expect(nextSound(new Set(), last)?.id).toBe('p')
    expect(nextSound(new Set(SOUNDS.map((s) => s.id)))).toBeNull()
  })
})
