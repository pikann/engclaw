import { describe, expect, it } from 'vitest'
import { ALIGNMENT_FLOOR, alignPhones } from './phone-align'
import type { PhoneRecognition } from './compare'

const vocab = ['<pad>', 'k', 'æ', 't', 'ɑ']

/** Posteriors with one near-certain token per frame. */
function recognition(frames: string[]): PhoneRecognition {
  const logPosteriors = new Float32Array(frames.length * vocab.length).fill(Math.log(0.001))
  frames.forEach((token, f) => {
    logPosteriors[f * vocab.length + vocab.indexOf(token)] = Math.log(0.996)
  })
  return { phones: [], confidences: [], spans: [], logPosteriors, frames: frames.length, vocab }
}

const _ = '<pad>'

describe('alignPhones', () => {
  it('gives each word its frames and 0 for phones that were the best ones where expected', () => {
    const rec = recognition([_, _, 'k', _, 'æ', 't', _, 'k', _, _])
    const { words, span } = alignPhones(rec, [['k', 'æ', 't'], ['k']])
    expect(words).toEqual([
      { start: 2, end: 6, mean: 0, min: 0 },
      { start: 7, end: 8, mean: 0, min: 0 },
    ])
    expect(span).toEqual([2, 8])
  })

  it('scores a replaced phone far below 0, in its own word only', () => {
    const rec = recognition([_, 'k', _, 'ɑ', _, 't', _, 'k'])
    const [first, second] = alignPhones(rec, [['k', 'æ', 't'], ['k']]).words
    expect(first!.min).toBeLessThan(-5)
    expect(first!.mean).toBeCloseTo(first!.min / 3)
    expect(second!.min).toBe(0)
  })

  it('needs a blank between two identical phones, as CTC does', () => {
    // Two frames cannot hold `k blank k`.
    expect(alignPhones(recognition(['k', 'k']), [['k'], ['k']]).words[1]!.min).toBe(ALIGNMENT_FLOOR)
    expect(alignPhones(recognition(['k', _, 'k']), [['k'], ['k']]).words[1]!.min).toBe(0)
  })

  it('gives the lowest score and no span when the audio is too short for the text', () => {
    const { words, span } = alignPhones(recognition(['k']), [['k', 'æ', 't']])
    expect(words).toEqual([{ start: 0, end: 1, mean: ALIGNMENT_FLOOR, min: ALIGNMENT_FLOOR }])
    expect(span).toBeNull()
  })

  it('returns null for a word with no phone the model knows', () => {
    const rec = recognition([_, 'k'])
    expect(alignPhones(rec, [['k'], ['ʒ']]).words[1]).toBeNull()
    expect(alignPhones(rec, [['ʒ']])).toEqual({ words: [null], span: null })
  })

  it('aligns the same however few backpointers it keeps at once', () => {
    // Noisy posteriors and repeated phones, so many paths compete.
    let seed = 11
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    const frames = 211
    const logPosteriors = Float32Array.from({ length: frames * vocab.length }, () =>
      Math.log(random()),
    )
    const rec = { phones: [], confidences: [], spans: [], logPosteriors, frames, vocab }
    const groups = Array.from({ length: 20 }, (_, i) => (i % 3 ? ['k', 'æ', 't'] : ['t', 't', 'ɑ']))
    const whole = alignPhones(rec, groups, 'en', frames)
    expect(whole.span).not.toBeNull()
    for (const blockFrames of [1, 2, 15, 105, 210])
      expect(alignPhones(rec, groups, 'en', blockFrames), `${blockFrames}`).toEqual(whole)
    expect(alignPhones(rec, groups)).toEqual(whole)
  })
})
