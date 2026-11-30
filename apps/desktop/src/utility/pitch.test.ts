import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SPEECH_PITCH_RANGE } from '@engclaw/prosody'
import { loadBundledPitch as load, ort, PITCH_MODEL } from './pitch.testing'

const golden = new URL('../../../../tests/golden/', import.meta.url)

const SR = 16000
/** 16 kHz mono 16-bit PCM from the golden test audio. */
function wav(name: string): Float32Array {
  const bytes = readFileSync(new URL(`audio/${name}.wav`, golden))
  const data = bytes.indexOf('data') + 8
  const pcm = new Int16Array(
    bytes.buffer.slice(bytes.byteOffset + data, bytes.byteOffset + bytes.length),
  )
  return Float32Array.from(pcm, (v) => v / 32768)
}

/** The pitch at `t` seconds of the synthetic voice, 0 where it is silent. */
function spoken(t: number): number {
  if (t >= 0.2 && t < 1.2) return 110 + 110 * (t - 0.2)
  if (t >= 1.6 && t < 2.6) return 380 - 190 * (t - 1.6)
  return 0
}
/** Five harmonics following `spoken`: two glides, a low and a higher one, with silence around. */
function voice(seconds: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * SR))
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    const f = spoken(i / SR)
    if (!f) continue
    phase += (2 * Math.PI * f) / SR
    for (let k = 1; k <= 5; k++) out[i]! += (0.2 * Math.sin(k * phase)) / k
  }
  return out
}
const cents = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b))

describe('SwiftF0 with the bundled model', () => {
  it('follows a known pitch, frame i at i * 16 ms, and hears none in silence', async () => {
    const tracker = await load()
    const { f0, frameSec } = await tracker.track(voice(3), SPEECH_PITCH_RANGE)
    expect(frameSec).toBe(0.016)
    expect(f0).toHaveLength(Math.floor((3 * SR) / 256))
    let voiced = 0
    let right = 0
    for (let i = 0; i < f0.length; i++) {
      const t = i * frameSec
      // Away from the edges of a glide, where a frame holds both sound and silence.
      const inside = [t - 0.05, t, t + 0.05].map(spoken)
      if (inside.every((f) => f > 0)) {
        voiced++
        if (f0[i]! > 0 && cents(f0[i]!, spoken(t)) < 50) right++
      } else if (inside.every((f) => f === 0)) expect(f0[i], `at ${t} s`).toBe(0)
    }
    expect(voiced).toBeGreaterThan(100)
    expect(right / voiced).toBeGreaterThan(0.95)
    await tracker.dispose()
  })

  it('looks only inside the asked range', async () => {
    const tracker = await load()
    const { f0 } = await tracker.track(voice(3), { fmin: 75, fmax: 200 })
    expect(Math.max(...Array.from(f0))).toBeLessThanOrEqual(201)
    await tracker.dispose()
  })

  it('gives the recorded pitch on a golden recording', async () => {
    const tracker = await load()
    const { f0 } = await tracker.track(wav('bundled-developer'), SPEECH_PITCH_RANGE)
    const expected = (
      JSON.parse(readFileSync(new URL('pitch/bundled-developer.json', golden), 'utf8')) as {
        f0: number[]
      }
    ).f0
    expect(f0).toHaveLength(expected.length)
    expect(expected.filter((v) => v > 0).length).toBeGreaterThan(20)
    // Platforms may differ in the last digits, so a frame on the voicing threshold can flip.
    let flipped = 0
    expected.forEach((v, i) => {
      if (v > 0 !== f0[i]! > 0) flipped++
      else if (v > 0) expect(cents(f0[i]!, v), `frame ${i}`).toBeLessThan(5)
    })
    expect(flipped).toBeLessThanOrEqual(1)
    await tracker.dispose()
  })

  it('gives audio longer than one window the pitch of a single run over it', async () => {
    const clip = wav('bundled-harvard')
    // Over two windows of 30 s.
    const audio = new Float32Array(Math.ceil((65 * SR) / clip.length) * clip.length)
    for (let at = 0; at < audio.length; at += clip.length) audio.set(clip, at)
    const tracker = await load()
    const { f0 } = await tracker.track(audio, SPEECH_PITCH_RANGE)

    const session = await ort.InferenceSession.create(PITCH_MODEL, { executionProviders: ['cpu'] })
    const scalar = (v: number) => new ort.Tensor('float32', Float32Array.of(v), [])
    const out = await session.run({
      audio: new ort.Tensor('float32', audio, [1, audio.length]),
      fmin: scalar(SPEECH_PITCH_RANGE.fmin),
      fmax: scalar(SPEECH_PITCH_RANGE.fmax),
    })
    const pitch = out['pitch']!.data as Float32Array
    const confidence = out['confidence']!.data as Float32Array
    expect(f0).toHaveLength(pitch.length)
    let compared = 0
    for (let i = 0; i < f0.length; i++) {
      if (f0[i]! > 0) {
        expect(confidence[i], `frame ${i}`).toBeGreaterThan(0.499)
        expect(cents(f0[i]!, pitch[i]!), `frame ${i}`).toBeLessThan(1)
        compared++
      } else if (confidence[i]! > 0.501) {
        // Only digital silence may overrule a confident model.
        const peak = Math.max(...audio.subarray(i * 256, (i + 1) * 256).map(Math.abs))
        expect(peak, `frame ${i}`).toBeLessThan(0.001)
      }
    }
    expect(compared).toBeGreaterThan(1000)
    await session.release()
    await tracker.dispose()
  }, 30_000)

  it('gives one frame for a clip under 16 ms and none for no audio', async () => {
    const tracker = await load()
    expect((await tracker.track(new Float32Array(100), SPEECH_PITCH_RANGE)).f0).toHaveLength(1)
    expect((await tracker.track(new Float32Array(0), SPEECH_PITCH_RANGE)).f0).toHaveLength(0)
    await tracker.dispose()
  })
})
