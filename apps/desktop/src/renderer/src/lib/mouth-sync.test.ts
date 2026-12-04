import { describe, expect, it } from 'vitest'
import { movement, voicedSpan } from './mouth-sync'

const total = (ms: { ms: number }[]): number => ms.reduce((n, f) => n + f.ms, 0)

describe('voicedSpan', () => {
  const samples = new Float32Array(1000)
  samples.fill(0.5, 200, 700)

  it('leaves out the silence around the voice', () => {
    expect(voicedSpan({ samples, sampleRate: 1000, rate: 1 })).toEqual({
      delayMs: 200,
      durationMs: 500,
    })
  })
  it('stretches with slower playback', () => {
    expect(voicedSpan({ samples, sampleRate: 1000, rate: 0.5 })).toEqual({
      delayMs: 400,
      durationMs: 1000,
    })
  })
  it('keeps a silent clip whole', () => {
    expect(voicedSpan({ samples: new Float32Array(100), sampleRate: 1000, rate: 1 })).toEqual({
      delayMs: 0,
      durationMs: 100,
    })
  })
})

describe('movement', () => {
  const phones = (f: { phone: string }[]): string[] => f.map((x) => x.phone)

  it('ends closed when nothing is held', () => {
    expect(phones(movement(['p'], { playId: 1 }))).toEqual(['p', ''])
  })
  it('waits for the voice and lasts as long as it', () => {
    const f = movement(['k', 'æ', 't'], { playId: 1, delayMs: 200, durationMs: 900 })
    expect(phones(f)).toEqual(['', 'k', 'æ', 't', ''])
    expect(f[0]!.ms).toBe(200)
    expect(total(f.slice(1))).toBeCloseTo(900)
  })
  it('shows a held single sound without a closed mouth first', () => {
    expect(phones(movement(['p'], { playId: 0, holdPhones: ['p'] }))).toEqual(['p', 'p'])
  })
  it('replays a held single sound from a closed mouth, slowly enough to see', () => {
    const f = movement(['p'], { playId: 1, holdPhones: ['p'] })
    expect(phones(f)).toEqual(['', 'p', '', 'p'])
    expect(f[1]!.ms).toBeCloseTo(900)
  })
  it('starts closed even when the clip has no leading silence, then returns to the held sound', () => {
    const f = movement(['p', 'ɛ', 'n'], {
      playId: 2,
      delayMs: 0,
      durationMs: 600,
      holdPhones: ['p'],
    })
    expect(phones(f)).toEqual(['', 'p', 'ɛ', 'n', '', 'p'])
    expect(total(f.slice(0, 4))).toBeCloseTo(600)
  })
})
