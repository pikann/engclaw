import { describe, expect, it } from 'vitest'
import { isOffensive, parseFrequencyList } from './similar-words-sources'

describe('similar-words sources', () => {
  it('ranks the plain words of a frequency list once, in order', () => {
    const ranks = parseFrequencyList("you 100\nI'm 90\n123 80\nYou 70\nthree 60\n")
    expect([...ranks]).toEqual([
      ['you', 1],
      ["i'm", 2],
      ['three', 3],
    ])
  })

  it('knows offensive words without catching the words that contain them', () => {
    expect(isOffensive('shit')).toBe(true)
    expect(isOffensive('class')).toBe(false)
    expect(isOffensive('three')).toBe(false)
  })
})
