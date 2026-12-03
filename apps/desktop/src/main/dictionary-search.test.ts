import { describe, expect, it } from 'vitest'
import { mergeResults } from './dictionary-search'

const builtin = [
  { id: 1, word: 'water', match: 'prefix' as const },
  { id: 2, word: 'waterfall', match: 'prefix' as const },
  { id: 3, word: 'wafer', match: 'fuzzy' as const },
]

describe('mergeResults', () => {
  it('leaves the built-in results alone when nothing else has other words', () => {
    expect(mergeResults(builtin, [{ word: 'Water', from: 'x' }], 'water', 20)).toBe(builtin)
  })

  it('puts installed words among the prefix matches, guesses last, within the limit', () => {
    const merged = mergeResults(builtin, [{ word: 'waterish', from: 'Mine' }], 'water', 3)
    expect(merged.map((r) => `${r.word}:${r.id}`)).toEqual([
      'water:1',
      'waterish:-1',
      'waterfall:2',
    ])
    expect(merged[1]).toMatchObject({ from: 'Mine' })
  })
})
