import { describe, expect, it } from 'vitest'
import {
  cameThrough,
  correctedFindings,
  pronunciationFindings,
  replacedWords,
  textMatchesAudio,
  wordSpans,
  type SoundEvidence,
} from './findings'
import { splitWords } from './compare'

const ok = (expected: string): SoundEvidence => ({
  expected,
  heard: expected,
  confidence: 0,
  said: true,
  alignment: 0,
})
const off = (
  expected: string,
  heard: string,
  confidence: number,
  alignment: number,
): SoundEvidence => ({ expected, heard, confidence, alignment, said: false })
const one = (word: string, ...sounds: SoundEvidence[]) => ({ words: [word], reports: [sounds] })

describe('pronunciationFindings', () => {
  const think = (confidence: number, alignment: number) =>
    one('think', off('θ', 't', confidence, alignment), ok('ɪ'), ok('ŋ'), ok('k'))

  it.each([
    ['light', 0.9, -8, true],
    ['light', 0.89, -8, false],
    ['light', 0.9, -7.9, false],
    ['balanced', 0.5, -6, true],
    ['balanced', 0.49, -6, false],
    ['balanced', 0.5, -5.9, false],
    ['detailed', 0.5, -4, true],
    ['detailed', 0.49, -4, false],
    ['detailed', 0.5, -3.9, false],
  ] as const)('%s at confidence %s and alignment %s', (level, confidence, alignment, found) => {
    expect(pronunciationFindings(think(confidence, alignment), level)).toHaveLength(found ? 1 : 0)
  })

  it('describes the sound, its place and what came out', () => {
    expect(pronunciationFindings(think(0.8, -9), 'balanced')).toEqual([
      {
        position: 0,
        word: 'think',
        ipa: 'θɪŋk',
        target: 'θ',
        at: 'start',
        heard: 't',
        confidence: 0.8,
        alignment: -9,
      },
    ])
    const five = one('five', ok('f'), ok('aɪ'), off('v', '', 0.9, -10))
    expect(pronunciationFindings(five, 'balanced')[0]).toMatchObject({ at: 'end', heard: '' })
    const ship = one('washing', ok('w'), off('ʃ', 's', 0.9, -10), ok('ŋ'))
    expect(pronunciationFindings(ship, 'balanced')[0]).toMatchObject({ at: 'middle' })
  })

  it('leaves out accepted sounds, function words, reduced vowels and i heard as eɪ', () => {
    const accepted = { ...off('θ', 't', 1, -12), said: true }
    expect(pronunciationFindings(one('think', accepted), 'detailed')).toEqual([])
    expect(pronunciationFindings(one('The', off('ð', 'd', 1, -12)), 'detailed')).toEqual([])
    for (const vowel of ['ə', 'ɚ', 'ʌ'])
      expect(pronunciationFindings(one('about', off(vowel, 'a', 1, -12)), 'detailed')).toEqual([])
    for (const vowel of ['i', 'ɪ'])
      expect(pronunciationFindings(one('seat', off(vowel, 'eɪ', 1, -12)), 'detailed')).toEqual([])
    expect(pronunciationFindings(one('seat', off('i', 'ɪ', 1, -12)), 'detailed')).toHaveLength(1)
  })

  it('keeps the worst sound of each word and the three worst words', () => {
    const words = ['three', 'ship', 'very', 'light']
    const reports = [
      [off('θ', 't', 0.9, -7), off('ɹ', 'l', 0.9, -11)],
      [off('ʃ', 's', 0.9, -12)],
      [off('v', 'b', 0.9, -9)],
      [off('l', 'n', 0.9, -8)],
    ]
    const found = pronunciationFindings({ words, reports }, 'balanced')
    expect(found.map((f) => [f.word, f.target])).toEqual([
      ['ship', 'ʃ'],
      ['three', 'ɹ'],
      ['very', 'v'],
    ])
  })

  it('finds nothing in a clean sentence or without alignment scores', () => {
    expect(
      pronunciationFindings({ words: ['good', 'day'], reports: [[], []] }, 'detailed'),
    ).toEqual([])
    const old = { expected: 'θ', heard: 't', confidence: 1, said: false }
    expect(pronunciationFindings(one('think', old), 'detailed')).toEqual([])
  })
})

describe('textMatchesAudio', () => {
  it('rejects a text only when it fits badly and clearly worse than the transcript', () => {
    expect(textMatchesAudio(0.7, 0)).toBe(true)
    expect(textMatchesAudio(0.71, 0.1)).toBe(false)
    expect(textMatchesAudio(0.8, 0.6)).toBe(true)
    expect(textMatchesAudio(0.82, 0.6)).toBe(false)
    expect(textMatchesAudio(0.71)).toBe(false)
  })
})

describe('wordSpans', () => {
  it('finds the same words as the analysis, with their place in the text', () => {
    const text = "A well-known — fact, isn't it?"
    expect(wordSpans(text).map((s) => s.word.toLowerCase())).toEqual(splitWords(text))
    expect(wordSpans(text).map((s) => text.slice(s.start, s.end))).toEqual([
      'A',
      'well',
      'known',
      'fact',
      "isn't",
      'it',
    ])
  })
})

describe('replacedWords', () => {
  it('says what the transcript had where words were swapped one for one', () => {
    const words = (s: string) => s.split(' ')
    expect(replacedWords(words('i read tree books'), words('i read three books'))).toEqual(
      new Map([[2, 'tree']]),
    )
    expect(replacedWords(words('i read books'), words('i read three books'))).toEqual(new Map())
  })
})

describe('correctedFindings', () => {
  const words = ['i', 'want', 'photography']
  const phones = [['aɪ'], ['w', 'ɑ', 'n', 't'], ['f', 'ə', 't']]
  const heardAs = ['i', 'want', 'photo', 'graffiti']
  const evidence = (last: SoundEvidence[]) => ({ words, phones, reports: [[], [], last] })

  it('keeps the level rule where a corrected word passes it', () => {
    const [f] = correctedFindings(evidence([off('f', 'p', 0.9, -9)]), heardAs, 'balanced')
    expect(f).toMatchObject({ word: 'photography', target: 'f' })
    expect(f!.certainty).toBeUndefined()
  })

  it('only suggests a weaker sound, even at low confidence', () => {
    const [f] = correctedFindings(evidence([off('t', 'd', 0.1, -4.5)]), heardAs, 'balanced')
    expect(f).toMatchObject({ target: 't', certainty: 'possible' })
  })

  it('still offers the word when no sound differed', () => {
    expect(correctedFindings(evidence([]), heardAs, 'light')).toEqual([
      expect.objectContaining({ word: 'photography', ipa: 'fət', target: '', certainty: 'none' }),
    ])
  })

  it('puts corrected words before what stands out elsewhere, and ignores case', () => {
    const found = correctedFindings(
      { words, phones, reports: [[], [off('w', 'v', 0.9, -10)], []] },
      ['I', 'WANT', 'photos'],
      'balanced',
    )
    expect(found.map((f) => f.word)).toEqual(['photography', 'want'])
  })

  it('coaches a small word only when nothing else changed', () => {
    const small = { words: ['the', 'book'], phones: [['ð', 'ə'], ['b']], reports: [[], []] }
    expect(correctedFindings(small, ['a', 'book'], 'balanced')).toHaveLength(1)
    expect(correctedFindings(small, ['a', 'look'], 'balanced').map((f) => f.word)).toEqual(['book'])
  })

  it('finds nothing to add when the text is unchanged', () => {
    expect(correctedFindings(evidence([]), words, 'balanced')).toEqual([])
  })
})

describe('cameThrough', () => {
  const target = { target: 'ʊ' }
  const attempt = (sound: SoundEvidence) => [[ok('ɡ'), sound, ok('d')]]

  it('judges a retry by the rule that marks a word', () => {
    expect(cameThrough(attempt(off('ʊ', 'u', 0.9, -9)), target, 'balanced')).toBe(false)
    expect(cameThrough(attempt(off('ʊ', 'u', 0.4, -9)), target, 'balanced')).toBe(true)
    expect(cameThrough(attempt(off('ʊ', 'u', 0.9, -5)), target, 'balanced')).toBe(true)
    expect(cameThrough(attempt(off('ʊ', 'u', 0.9, -5)), target, 'detailed')).toBe(false)
  })

  it('uses the looser rule for a sound that was only suggested', () => {
    const suggested = { target: 'ʊ', certainty: 'possible' as const }
    expect(cameThrough(attempt(off('ʊ', 'u', 0.1, -5)), suggested, 'balanced')).toBe(false)
    expect(cameThrough(attempt(off('ʊ', 'u', 0.1, -3)), suggested, 'balanced')).toBe(true)
  })

  it('looks at the named sound only, or the whole word when none was named', () => {
    const other = [[ok('ɡ'), ok('ʊ'), off('d', 't', 0.9, -9)]]
    expect(cameThrough(other, target, 'balanced')).toBe(true)
    expect(cameThrough(other, { target: '', certainty: 'none' }, 'balanced')).toBe(false)
    expect(cameThrough([[]], target, 'balanced')).toBe(true)
  })

  // As the phone model reported a native voice saying "good": most sounds "changed", yet it fits.
  it('accepts a short word the recognizer mostly misreads', () => {
    const misread = [[off('ɡ', 'd', 0.9, -4.5), off('ʊ', 'o', 0.9, -3.8), off('d', 'r', 0.6, -1.3)]]
    expect(cameThrough(misread, target, 'balanced')).toBe(true)
  })

  it('never passes a recording that cannot be the word', () => {
    const silence = [[off('ɡ', '', 0, -5), off('ʊ', '', 0.4, -3.9), off('d', '', 0, -3.3)]]
    expect(cameThrough(silence, target, 'balanced')).toBe(false)
  })
})
