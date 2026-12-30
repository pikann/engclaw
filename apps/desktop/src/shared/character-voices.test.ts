import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import packs from '../../../../scripts/voice/packs.json'
import { CHARACTER_VOICES, speakingAs } from './character-voices'
import { PRACTICE_VOICES } from './practice-voice'

const male = {
  modelDir: '/model',
  cacheDir: '/cache',
  voice: 'am_michael',
  speed: 1.16,
  voicePath: join('/voices', 'am_michael.bin'),
}
const all = () => true

describe('speakingAs', () => {
  it('has a shipped pack for every voice the model does not bring', () => {
    const shipped = Object.keys(packs.packs).sort()
    expect(CHARACTER_VOICES.filter((v) => v !== PRACTICE_VOICES.female.voice)).toEqual(shipped)
  })

  it('keeps the learner’s voice when none or an unknown one is asked for', () => {
    expect(speakingAs(male, {}, '/voices', all)).toEqual(male)
    expect(speakingAs(male, { voice: '../secret' }, '/voices', all)).toEqual(male)
  })

  it('speaks with a character voice at its own speed', () => {
    expect(speakingAs(male, { voice: 'bf_emma' }, '/voices', all)).toEqual({
      modelDir: '/model',
      cacheDir: '/cache',
      voice: 'bf_emma',
      speed: 1,
      voicePath: join('/voices', 'bf_emma.bin'),
    })
  })

  it('takes af_heart from the model, not from the shipped packs', () => {
    expect(speakingAs(male, { voice: 'af_heart' }, '/voices', all)).not.toHaveProperty('voicePath')
  })

  it('knows the practice voices by gender', () => {
    expect(speakingAs(male, { voice: 'female' }, '/voices', all)).toEqual({
      modelDir: '/model',
      cacheDir: '/cache',
      voice: 'af_heart',
      speed: 1,
    })
  })

  it('applies the asked speed on top of the voice’s own', () => {
    expect(speakingAs(male, { speed: 0.9 }, '/voices', all).speed).toBe(1.04)
  })

  it('falls back to the learner’s voice when a pack is missing', () => {
    expect(speakingAs(male, { voice: 'bf_emma' }, '/voices', () => false)).toEqual(male)
  })
})
