import { describe, expect, it } from 'vitest'
import { comparePhones, wordReports, type PhoneRecognition } from './compare'
import { speechFeatures } from './speech-features'

const vocab = ['<pad>', 'k', 'æ', 't', 'ɑ']
const _ = '<pad>'

function recognition(frames: string[]): PhoneRecognition {
  const logPosteriors = new Float32Array(frames.length * vocab.length).fill(Math.log(0.001))
  frames.forEach((token, f) => {
    logPosteriors[f * vocab.length + vocab.indexOf(token)] = Math.log(0.996)
  })
  const hits = frames.flatMap((t, f) => (t === _ || frames[f - 1] === t ? [] : [[t, f] as const]))
  return {
    phones: hits.map(([t]) => t),
    confidences: hits.map(() => 1),
    spans: hits.map(([, f]) => [f, f + 1]),
    logPosteriors,
    frames: frames.length,
    vocab,
  }
}

const words = ['cat']
const groups = [['k', 'æ', 't']]
const clean = [_, 'k', _, 'æ', _, 't', _, _, _, _, _, _, _]
const features = (said: string[], reference = clean) => {
  const rec = recognition(said)
  return speechFeatures({
    said: rec,
    reference: recognition(reference),
    groups,
    comparison: comparePhones(rec, words, groups),
    reports: wordReports(rec, words, groups),
  })
}
const silence = (n: number) => Array.from({ length: n }, () => _)

describe('speechFeatures', () => {
  it('is all zero distance for speech identical to the reference', () => {
    const f = features(clean)
    expect(f).toMatchObject({
      phoneErrorRate: 0,
      alignmentMean: 0,
      alignmentMin: 0,
      editMean: 0,
      flaggedShare: 0,
      logLength: 0,
    })
    expect(f.posteriorDistance).toBeCloseTo(0)
    expect(f.posteriorDistanceRoot).toBeCloseTo(0)
  })

  it('does not change with silence before or after the speech', () => {
    const quiet = features([...silence(100), ...clean, ...silence(200)])
    const f = features(clean)
    for (const key of Object.keys(f) as (keyof typeof f)[]) expect(quiet[key]).toBeCloseTo(f[key])
  })

  it('measures the length of the speech against the reference', () => {
    const slow = [_, 'k', _, _, _, _, 'æ', _, _, _, _, 't', _]
    // First to last phone: 11 frames against 5.
    expect(features(slow).logLength).toBeCloseTo(Math.log(11 / 5))
  })

  it('reports a wrong sound in the error, alignment and distance features', () => {
    const f = features([_, 'k', _, 'ɑ', _, 't', _])
    expect(f.phoneErrorRate).toBeCloseTo(1 / 3)
    expect(f.alignmentMin).toBeLessThan(-5)
    expect(f.editMean).toBeGreaterThan(0)
    expect(f.posteriorDistance).toBeGreaterThan(0.05)
  })

  it('treats a recording too short for the text as badly aligned, not as perfect', () => {
    const f = features(['k'])
    expect(f.alignmentMean).toBe(-12)
  })
})
