import { describe, expect, it } from 'vitest'
import { paceScore, sequenceDistance, speechScore } from './score'
import type { SpeechFeatures } from './speech-features'

describe('sequenceDistance', () => {
  it('is zero for identical sequences', () => {
    const a = Float32Array.from([1, 2, 3, 4, 5, 6])
    expect(sequenceDistance(a, a, 2).distance).toBe(0)
  })

  it('averages the euclidean distance over the path', () => {
    const a = Float32Array.from([0, 0, 0, 0])
    const b = Float32Array.from([2, 0, 2, 0])
    expect(sequenceDistance(a, b, 2).distance).toBeCloseTo(2)
  })
})

const features = (values: readonly number[]): SpeechFeatures => {
  const [per, mean, min, edit, flagged, distance, root, length] = values as number[]
  return {
    phoneErrorRate: per!,
    alignmentMean: mean!,
    alignmentMin: min!,
    editMean: edit!,
    flaggedShare: flagged!,
    posteriorDistance: distance!,
    posteriorDistanceRoot: root!,
    logLength: length!,
  }
}
const perfect = features([0, 0, 0, 0, 0, 0.099798, 0.135327, -0.057987])
const middling = features([0.0526, -0.107294, -0.448183, 0, 0, 0.114632, 0.131522, 0.745107])
const poor = features([0.8824, -5.029402, -6.700901, 0.796358, 1, 0.120384, 0.167825, 1.651402])

describe('speechScore', () => {
  // Recordings of the fitting run (ENGC-170), with the scores it gave them.
  it('gives the fitted score', () => {
    expect(speechScore(perfect)).toBe(100)
    expect(speechScore(middling)).toBeCloseTo(67.25, 1)
    expect(
      speechScore(
        features([0.7273, -2.388712, -4.004653, 0.450158, 0.5, 0.251568, 0.380848, 0.197531]),
      ),
    ).toBeCloseTo(29.37, 1)
    expect(speechScore(poor)).toBeCloseTo(2.22, 1)
  })

  it('stays within 0 to 100', () => {
    const hopeless = features([5, -12, -12, 1, 1, 1, 1, 6])
    expect(speechScore(hopeless)).toBeGreaterThanOrEqual(0)
    expect(speechScore(hopeless)).toBeLessThan(5)
    expect(speechScore(features([0, 0, 0, 0, 0, 0, 0, -3]))).toBe(100)
  })

  it('falls with more errors, worse fit and slower speech', () => {
    const base = speechScore(middling)
    for (const worse of [
      { phoneErrorRate: 0.4 },
      { alignmentMean: -2 },
      { editMean: 0.3 },
      { logLength: 1.4 },
    ])
      expect(speechScore({ ...middling, ...worse }), JSON.stringify(worse)).toBeLessThan(base)
  })
})

describe('paceScore', () => {
  it('is 100 when as fast as the reference or faster, 50 when twice as long', () => {
    expect(paceScore(0)).toBe(100)
    expect(paceScore(-0.5)).toBe(100)
    expect(paceScore(Math.log(2))).toBeCloseTo(50)
  })
})
