import { describe, expect, it } from 'vitest'
import type { PhoneRecognition } from './compare'
import { wordTimings } from './word-timing'

const vocab = ['<pad>', 'k', 'æ', 't', 'ɑ']
const _ = '<pad>'

function recognition(frames: string[]): PhoneRecognition {
  const logPosteriors = new Float32Array(frames.length * vocab.length).fill(Math.log(0.001))
  frames.forEach((token, f) => {
    logPosteriors[f * vocab.length + vocab.indexOf(token)] = Math.log(0.996)
  })
  return { phones: [], confidences: [], spans: [], logPosteriors, frames: frames.length, vocab }
}

/** 50 frames per second: `k æ` in frames 10-20, `t` at 30. */
const audio = [
  ...Array<string>(10).fill(_),
  'k',
  ...Array<string>(8).fill(_),
  'æ',
  ...Array<string>(10).fill(_),
  't',
  ...Array<string>(19).fill(_),
]

describe('wordTimings', () => {
  it('times each word from its phones, shifted by the typical early firing of the model', () => {
    const timed = wordTimings(
      recognition(audio),
      'ka — t!',
      [
        { word: 'ka', phones: ['k', 'æ'] },
        { word: 't', phones: ['t'] },
      ],
      1,
    )!
    // `—` has no word, so it gets no time.
    expect(timed.map((w) => w.text)).toEqual(['ka', 't!'])
    expect(timed[0]!.start).toBeCloseTo(0.2 + 0.04)
    expect(timed[0]!.end).toBeCloseTo(0.4 + 0.02)
    expect(timed[1]!.start).toBeCloseTo(0.6 + 0.04)
  })

  it('gives a token of several words (well-known) all their phones', () => {
    const timed = wordTimings(
      recognition(audio),
      'k-a t',
      [
        { word: 'k', phones: ['k'] },
        { word: 'a', phones: ['æ'] },
        { word: 't', phones: ['t'] },
      ],
      1,
    )!
    expect(timed[0]!.end).toBeCloseTo(0.42)
    expect(timed).toHaveLength(2)
  })

  it('keeps words in order, inside the audio, never of zero length', () => {
    const tight = recognition(['k', 'æ', 't'])
    const timed = wordTimings(
      tight,
      'ka t',
      [
        { word: 'ka', phones: ['k', 'æ'] },
        { word: 't', phones: ['t'] },
      ],
      0.06,
    )!
    for (const [i, w] of timed.entries()) {
      expect(w.end).toBeGreaterThan(w.start)
      expect(w.end).toBeLessThanOrEqual(0.06)
      if (i) expect(w.start).toBeGreaterThanOrEqual(timed[i - 1]!.end)
    }
  })

  it('returns null when the audio is too short for the text', () => {
    expect(
      wordTimings(recognition(['k']), 'ka t', [{ word: 'ka', phones: ['k', 'æ', 't'] }], 0.02),
    ).toBeNull()
  })
})
