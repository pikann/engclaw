import { describe, expect, it } from 'vitest'
import { pitchAt } from './index'

const track = { f0: Float32Array.of(100, 110, 0, 130, 140), frameSec: 0.016 }

describe('pitchAt', () => {
  it('takes the nearest track frame at each time, keeping unvoiced frames', () => {
    expect(Array.from(pitchAt(track, 3, 0.032))).toEqual([100, 0, 140])
    expect(Array.from(pitchAt(track, 4, 0.01))).toEqual([100, 110, 110, 0])
  })

  it('holds the last frame past the end of the track', () => {
    expect(Array.from(pitchAt(track, 5, 0.032))).toEqual([100, 0, 140, 140, 140])
  })

  it('is unvoiced everywhere for an empty track', () => {
    expect(Array.from(pitchAt({ f0: [], frameSec: 0.016 }, 3, 0.032))).toEqual([0, 0, 0])
  })
})
