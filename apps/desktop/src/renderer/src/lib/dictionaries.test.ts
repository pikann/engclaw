import { describe, expect, it } from 'vitest'
import { importPercent, isLastInUse, languageName, moved } from './dictionaries'

describe('dictionary helpers', () => {
  it('moves a dictionary one place and stops at the ends', () => {
    expect(moved(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moved(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
    expect(moved(['a', 'b'], 'a', -1)).toEqual(['a', 'b'])
    expect(moved(['a', 'b'], 'x', 1)).toEqual(['a', 'b'])
  })

  it('knows the last dictionary in use', () => {
    const list = [
      { id: 'a', enabled: true },
      { id: 'b', enabled: false },
    ]
    expect(isLastInUse(list, 'a')).toBe(true)
    expect(isLastInUse([...list, { id: 'c', enabled: true }], 'a')).toBe(false)
  })

  it('reports progress only when the amount of work is known', () => {
    expect(importPercent(null)).toBeNull()
    expect(importPercent({ token: 't', phase: 'unpacking', done: 3, total: 0 })).toBeNull()
    expect(importPercent({ token: 't', phase: 'importing', done: 1, total: 4 })).toBe(25)
  })

  it('names languages, falling back to the tag', () => {
    expect(languageName('vi', 'en')).toBe('Vietnamese')
    expect(languageName('!!', 'en')).toBe('!!')
  })
})
