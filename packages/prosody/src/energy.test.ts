import { describe, expect, it } from 'vitest'
import golden from '../test-data/golden.json'
import { rms } from './index'

describe('rms', () => {
  it('is amp / sqrt2 for a sine, on 1 + floor(n / hop) frames', () => {
    const sr = 22050
    const y = new Float32Array(sr / 2).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 200 * i) / sr))
    expect(rms(y).length).toBe(1 + Math.floor(y.length / 512))
    expect(rms(y)[10]).toBeCloseTo(0.5 / Math.SQRT2, 2)
  })

  it('matches librosa 0.11 on the golden audio', () => {
    const pcm = Buffer.from(golden.pcm16, 'base64')
    const int16 = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 2)
    const out = rms(Float32Array.from(int16, (v) => v / 32767))
    expect(out.length).toBe(golden.rms.length)
    golden.rms.forEach((v, i) => expect(out[i]).toBeCloseTo(v, 5))
  })
})
