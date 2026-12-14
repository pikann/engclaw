import { describe, expect, it } from 'vitest'
import { countWords, overallBand } from './writing'

describe('countWords', () => {
  it('counts hyphenated words, contractions and numbers once', () => {
    expect(countWords("I don't study full-time: 1,000 others do.")).toBe(7)
  })

  it('counts nothing in punctuation and spaces', () => {
    expect(countWords(' … — \n ')).toBe(0)
  })
})

describe('overallBand', () => {
  it.each([
    [[6, 6, 6, 6], 6],
    [[6, 6, 6, 7], 6],
    [[6, 6, 7, 7], 6.5],
    [[6, 7, 7, 7], 6.5],
  ])('rounds %j down to %d', (bands, expected) => {
    expect(overallBand(bands)).toBe(expected)
  })
})
