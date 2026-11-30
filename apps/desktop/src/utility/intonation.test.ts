import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { analyzeIntonation } from './intonation'
import type { PitchTracker } from './pitch'
import { loadBundledPitch } from './pitch.testing'

/** A voiced tone whose pitch glides between two frequencies. */
function glide(seconds: number, from: number, to: number, sr = 16000): Float32Array {
  const out = new Float32Array(Math.round(seconds * sr))
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    const f = from + ((to - from) * i) / out.length
    phase += (2 * Math.PI * f) / sr
    out[i] = 0.5 * Math.sin(phase)
  }
  return out
}

describe('analyzeIntonation', () => {
  let pitch: PitchTracker
  beforeAll(async () => {
    pitch = await loadBundledPitch()
  })
  afterAll(() => pitch.dispose())

  it('scores a matching glide high and the opposite glide low', async () => {
    const ref = glide(1.5, 110, 200)
    const same = await analyzeIntonation(glide(1.5, 110, 200), { audio: ref }, pitch)
    const opposite = await analyzeIntonation(glide(1.5, 200, 110), { audio: ref }, pitch)
    expect(same.result.score).toBeGreaterThan(85)
    expect(opposite.result.score).toBeLessThan(same.result.score - 25)
  })

  it('reuses a cached reference contour and returns the same score', async () => {
    const ref = glide(1.5, 110, 200)
    const first = await analyzeIntonation(glide(1.5, 120, 190), { audio: ref }, pitch)
    const cached = await analyzeIntonation(
      glide(1.5, 120, 190),
      { contour: first.referenceContour },
      pitch,
    )
    expect(cached.result.score).toBeCloseTo(first.result.score, 0)
  })

  it('rejects a reference that is too short', async () => {
    await expect(
      analyzeIntonation(glide(1, 100, 150), { audio: new Float32Array(100) }, pitch),
    ).rejects.toThrow(/too short/)
  })

  it('rejects a recording or reference without any pitch instead of scoring 0', async () => {
    const ref = glide(1.5, 110, 200)
    const silence = new Float32Array(24000)
    await expect(analyzeIntonation(silence, { audio: ref }, pitch)).rejects.toThrow(/recording/)
    await expect(analyzeIntonation(ref, { audio: silence }, pitch)).rejects.toThrow(/reference/)
  })
})
