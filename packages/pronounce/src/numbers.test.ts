import { describe, expect, it } from 'vitest'
import { spellNumbers } from './numbers'

describe('spellNumbers', () => {
  it.each([
    ['I have 3 dogs.', 'I have three dogs.'],
    ['0 and 15 and 20', 'zero and fifteen and twenty'],
    ['It costs 345', 'It costs three hundred and forty five'],
    ['1,000 people', 'one thousand people'],
    ['2026', 'two thousand and twenty six'],
    ['1,250,001', 'one million two hundred and fifty thousand and one'],
  ])('writes %s in words', (text, words) => {
    expect(spellNumbers(text)).toBe(words)
  })

  it('leaves what is not a plain whole number as it is', () => {
    for (const text of ['3.5', '1st', 'MP3', '10:30', '12345678901', 'no digits'])
      expect(spellNumbers(text)).toBe(text)
  })
})
