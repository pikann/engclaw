import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyzeSegmentProsody, type PitchTrack, type TimedWord } from './index'

const SR = 16000

/** 16 kHz mono 16-bit WAV from tests/golden/audio. */
function golden(name: string): Float32Array {
  const b = readFileSync(new URL(`../../../tests/golden/audio/${name}.wav`, import.meta.url))
  const pcm = new Int16Array(
    b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length - ((b.length - 44) % 2)),
  )
  return Float32Array.from(pcm, (v) => v / 32768)
}

function join(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

const silence = (seconds: number) => new Float32Array(Math.round(seconds * SR))
const seconds = (a: Float32Array) => a.length / SR
/** For tests that are not about pitch. */
const noPitch: PitchTrack = { f0: [], frameSec: 0.016 }

describe('pauses on golden audio', () => {
  const a = golden('bundled-developer')
  const b = golden('bundled-developer1')

  it('finds an inserted silence between two utterances with its length', () => {
    const audio = join(a, silence(0.6), b)
    const words: TimedWord[] = [
      { text: 'one', start: 0.05, end: seconds(a) - 0.05 },
      { text: 'two', start: seconds(a) + 0.6 + 0.05, end: seconds(audio) - 0.05 },
    ]
    const { pauses } = analyzeSegmentProsody(audio, SR, words, noPitch)
    expect(pauses).toHaveLength(1)
    expect(pauses[0]!.afterWordIndex).toBe(0)
    // the 0.6 s inserted plus the natural silence at the edges of both clips
    expect(pauses[0]!.duration).toBeGreaterThanOrEqual(0.55)
    expect(pauses[0]!.duration).toBeLessThanOrEqual(0.9)
  })

  it('reports no pause for words that follow each other in continuous speech', () => {
    const d = seconds(a)
    const words = [0, 1, 2, 3].map((i) => ({
      text: 'word',
      start: (d * i) / 4 + 0.02,
      end: (d * (i + 1)) / 4 - 0.02,
    }))
    expect(analyzeSegmentProsody(a, SR, words, noPitch).pauses).toEqual([])
  })

  it('drops an alignment gap the audio does not confirm as silence', () => {
    const d = seconds(a)
    const words: TimedWord[] = [
      { text: 'one', start: 0.1, end: d / 2 - 0.3 },
      { text: 'two', start: d / 2 + 0.3, end: d - 0.1 },
    ]
    expect(analyzeSegmentProsody(a, SR, words, noPitch).pauses).toEqual([])
  })

  it('ignores gaps shorter than the pause threshold', () => {
    const audio = join(a, silence(0.1), b)
    const words: TimedWord[] = [
      { text: 'one', start: 0.05, end: seconds(a) },
      { text: 'two', start: seconds(a) + 0.1, end: seconds(audio) - 0.05 },
    ]
    expect(analyzeSegmentProsody(audio, SR, words, noPitch).pauses).toEqual([])
  })
})

describe('word timing', () => {
  it('keeps the aligned times in order, in seconds, rounded to milliseconds', () => {
    const a = golden('bundled-developer')
    const words: TimedWord[] = [
      { text: 'the', start: 0.1234, end: 0.5 },
      { text: 'stale', start: 0.6, end: 1.0 },
    ]
    const out = analyzeSegmentProsody(a, SR, words, noPitch).words
    expect(out.map((w) => [w.text, w.start, w.end])).toEqual([
      ['the', 0.123, 0.5],
      ['stale', 0.6, 1],
    ])
  })

  it('returns nothing for no words', () => {
    expect(analyzeSegmentProsody(golden('bundled-developer'), SR, [], noPitch)).toEqual({
      words: [],
      pauses: [],
    })
  })
})

interface Tone {
  sec: number
  from: number
  to: number
  amp: number
}

/** Voiced tones with a pitch glide and constant amplitude, one after another, and their pitch. */
function voiced(
  tones: readonly Tone[],
  frameSec = 0.016,
): { audio: Float32Array; pitch: PitchTrack } {
  const hz: number[] = []
  for (const { sec, from, to } of tones) {
    const n = Math.round(sec * SR)
    for (let i = 0; i < n; i++) hz.push(from + ((to - from) * i) / n)
  }
  const audio = new Float32Array(hz.length)
  let phase = 0
  let i = 0
  for (const { sec, amp } of tones)
    for (const end = i + Math.round(sec * SR); i < end; i++) {
      phase += (2 * Math.PI * hz[i]!) / SR
      audio[i] = amp * Math.sin(phase)
    }
  const f0 = Array.from(
    { length: Math.floor(audio.length / (frameSec * SR)) },
    (_, k) => hz[Math.round(k * frameSec * SR)]!,
  )
  return { audio, pitch: { f0, frameSec } }
}

describe('pitch and stress', () => {
  const glides: Tone[] = [
    { sec: 0.5, from: 120, to: 200, amp: 0.3 },
    { sec: 0.5, from: 200, to: 120, amp: 0.3 },
    { sec: 0.5, from: 150, to: 150, amp: 0.3 },
  ]
  const glideWords = [0, 1, 2].map((i) => ({
    text: 'ab',
    start: i * 0.5 + 0.05,
    end: i * 0.5 + 0.45,
  }))

  it('labels rising, falling and flat words and gives a contour in semitones', () => {
    const { audio, pitch } = voiced(glides)
    const [up, down, flat] = analyzeSegmentProsody(audio, SR, glideWords, pitch).words
    expect(up!.pitch.direction).toBe('rising')
    expect(down!.pitch.direction).toBe('falling')
    expect(flat!.pitch.direction).toBe('flat')
    expect(up!.pitch.contour).toHaveLength(5)
    expect(up!.pitch.contour[4]!).toBeGreaterThan(up!.pitch.contour[0]! + 3)
  })

  it('reads the track by its own frame length', () => {
    const coarse = voiced(glides, 0.016)
    const fine = voiced(glides, 0.01)
    const of = (v: typeof fine) =>
      analyzeSegmentProsody(v.audio, SR, glideWords, v.pitch).words.map((w) => w.pitch)
    const [a, b] = [of(coarse), of(fine)]
    expect(b.map((p) => p.direction)).toEqual(a.map((p) => p.direction))
    b.forEach((p, i) => p.contour.forEach((v, k) => expect(v).toBeCloseTo(a[i]!.contour[k]!, 0)))
  })

  it('gives unvoiced words an empty contour', () => {
    const out = analyzeSegmentProsody(silence(0.5), SR, [{ text: 'sh', start: 0.05, end: 0.45 }], {
      f0: new Float32Array(31),
      frameSec: 0.016,
    }).words
    expect(out[0]!.pitch.contour).toEqual([])
  })

  it('flags the loud, long, high word as stressed and few others', () => {
    const quiet = { sec: 0.3, from: 140, to: 140, amp: 0.05 }
    const { audio, pitch } = voiced([
      quiet,
      quiet,
      { sec: 0.6, from: 190, to: 190, amp: 0.5 },
      quiet,
      quiet,
    ])
    const edges = [0, 0.3, 0.6, 1.2, 1.5, 1.8]
    const words = edges.slice(0, -1).map((s, i) => ({
      text: 'word',
      start: s + 0.02,
      end: edges[i + 1]! - 0.02,
    }))
    const out = analyzeSegmentProsody(audio, SR, words, pitch).words
    expect(out.map((w) => w.stressed)).toEqual([false, false, true, false, false])
  })

  it('flags no word when there are fewer than three', () => {
    const { audio, pitch } = voiced([
      { sec: 0.4, from: 140, to: 140, amp: 0.05 },
      { sec: 0.4, from: 190, to: 190, amp: 0.5 },
    ])
    const words = [
      { text: 'a', start: 0, end: 0.4 },
      { text: 'b', start: 0.4, end: 0.8 },
    ]
    expect(analyzeSegmentProsody(audio, SR, words, pitch).words.some((w) => w.stressed)).toBe(false)
  })
})
