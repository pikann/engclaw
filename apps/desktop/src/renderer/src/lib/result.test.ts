import { describe, expect, it } from 'vitest'
import type { PronunciationResult } from '@engclaw/ipc-contract'
import {
  countUp,
  firstFlagged,
  heardSounds,
  isWrongPhone,
  recognizeWords,
  scoreTone,
  subScores,
  verdictOf,
  wordChips,
} from './result'

const err = (position: number, word: string) => ({
  position,
  word,
  expected: 'x',
  actual: 'y',
  actual_word: '',
  phone_distance: 1,
  confidence: 0.6,
  phones: [],
})
const result = (errors: ReturnType<typeof err>[]) =>
  ({
    transcribe: 'the quick',
    differences: {
      errors,
      expected_phones: [
        ['ð', 'ə'],
        ['k', 'w'],
        ['b', 'r'],
      ],
      heard_phones: ['ð', 'ə', 'k'],
      heard_phones_confidence: [0.9, 0.2, 0.5],
    },
  }) as unknown as PronunciationResult

describe('result view model', () => {
  it('marks words the recognizer understood independently of phoneme errors', () => {
    expect(recognizeWords(['a', 'question', 'for', 'you'], 'A QUESTION, FOR YOU!')).toEqual(
      ['a', 'question', 'for', 'you'].map((heard) => ({ matched: true, heard })),
    )
    expect(recognizeWords(['question', 'question', 'today'], 'QUESTION today')).toEqual([
      { matched: true, heard: 'question' },
      { matched: false },
      { matched: true, heard: 'today' },
    ])
    expect(recognizeWords(['a', 'question'], 'a suggestion')[1]).toEqual({
      matched: false,
      heard: 'suggestion',
    })
  })

  it('builds one chip per word and attaches errors by position', () => {
    const chips = wordChips(result([err(1, 'quick')]), 'The quick, brown!')
    expect(chips.map((c) => c.word)).toEqual(['the', 'quick', 'brown'])
    expect(chips.map((c) => !!c.error)).toEqual([false, true, false])
  })

  it("carries each word's expected sounds, including correct words", () => {
    const chips = wordChips(
      {
        ...result([err(1, 'quick')]),
        differences: {
          ...result([]).differences,
          expected_phones: [['ð', 'ə'], ['k', 'w'], ['b']],
        },
      } as never,
      'the quick brown',
    )
    expect(chips.map((c) => c.expected)).toEqual([['ð', 'ə'], ['k', 'w'], ['b']])
  })

  it('auto-selects the first flagged word and counts the verdict', () => {
    const chips = wordChips(result([err(2, 'brown'), err(1, 'quick')]), 'the quick brown')
    expect(firstFlagged(chips)).toBe(1)
    expect(verdictOf(chips)).toEqual({ flagged: 2, total: 3 })
  })

  it('selects nothing when no word is flagged', () => {
    expect(firstFlagged(wordChips(result([]), 'the quick brown'))).toBeNull()
  })

  it('underlines phones from confidence 0.5', () => {
    expect(isWrongPhone(0.49)).toBe(false)
    expect(isWrongPhone(0.5)).toBe(true)
  })

  it('greys heard phones with low confidence', () => {
    expect(heardSounds(result([])).map((s) => s.confident)).toEqual([true, false, true])
  })

  it('counts up with ease-out and clamps', () => {
    expect(countUp(80, 0)).toBe(0)
    expect(countUp(80, 450)).toBeGreaterThan(40)
    expect(countUp(80, 5000)).toBe(80)
    expect(countUp(130, 5000)).toBe(100)
  })

  it('picks a tone by score', () => {
    expect([90, 70, 30].map(scoreTone)).toEqual(['good', 'ok', 'poor'])
  })
})

describe('recognizeWords with numbers', () => {
  it('matches digits with the same number in words, either way round', () => {
    expect(recognizeWords(['i', 'have', 'three', 'dogs'], 'I have 3 dogs.')[2]!.matched).toBe(true)
    expect(recognizeWords(['take', '25', 'steps'], 'Take twenty five steps')).toEqual([
      { matched: true, heard: 'take' },
      { matched: true, heard: 'twenty five' },
      { matched: true, heard: 'steps' },
    ])
    expect(recognizeWords(['take', '25'], 'take twenty')[1]!.matched).toBe(false)
  })
})

describe('subScores', () => {
  const rates = (phoneme_error_rate: number, word_error_rate: number, pace?: number) =>
    ({
      pace,
      differences: { phoneme_error_rate, word_error_rate },
    }) as unknown as PronunciationResult

  it('shows sounds right, words recognised and the speaking pace', () => {
    expect(subScores(rates(0.12, 0.4, 83.4))).toEqual({ accuracy: 88, words: 60, pace: 83 })
  })

  it('clamps to the 0-100 range', () => {
    expect(subScores(rates(1.5, 0, 140))).toEqual({ accuracy: 0, words: 100, pace: 100 })
  })

  it('has no pace where none was measured', () => {
    expect(subScores(rates(0, 0)).pace).toBeNull()
  })
})
