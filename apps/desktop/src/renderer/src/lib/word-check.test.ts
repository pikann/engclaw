import { describe, expect, it } from 'vitest'
import { checkedParts, checkWord } from '@/lib/word-check'
import { mandarinResult } from '../../../utility/mandarin'

const result = (
  transcribe: string,
  phones: { expected: string; heard: string; confidence: number }[] = [],
) =>
  ({
    transcribe,
    differences: {
      errors: phones.length
        ? [
            {
              position: 0,
              word: 'x',
              expected: '',
              actual: '',
              actual_word: '',
              phone_distance: 1,
              confidence: 1,
              phones,
            },
          ]
        : [],
    },
  }) as unknown as Parameters<typeof checkWord>[2]

describe('checkWord', () => {
  it('passes an English word heard clearly', () => {
    expect(checkWord('Hello', 'en', result('hello.'))).toEqual({
      recognized: 1,
      total: 1,
      passed: true,
    })
  })

  it('counts the words of a phrase that were heard', () => {
    expect(checkWord('break the ice', 'en', result('break the eyes'))).toMatchObject({
      recognized: 2,
      total: 3,
      passed: false,
    })
  })

  it('fails a word heard but with a sound likely said wrong', () => {
    const check = checkWord(
      'think',
      'en',
      result('think', [{ expected: 'θ', heard: 's', confidence: 0.95 }]),
    )
    expect(check).toMatchObject({ recognized: 1, unclearSound: 'θ', passed: false })
  })

  it('ignores a low-confidence sound difference', () => {
    expect(
      checkWord('think', 'en', result('think', [{ expected: 'θ', heard: 's', confidence: 0.1 }])),
    ).toMatchObject({ passed: true })
  })

  it('checks Chinese character by character', () => {
    expect(checkWord('你好', 'zh', mandarinResult('你好', '你好。'))).toEqual({
      recognized: 2,
      total: 2,
      passed: true,
    })
    expect(checkWord('谢谢你', 'zh', mandarinResult('谢谢你', '谢谢'))).toMatchObject({
      recognized: 2,
      total: 3,
      passed: false,
    })
  })

  it('treats Traditional and Simplified characters alike, as the result does', () => {
    expect(checkWord('謝謝', 'zh', mandarinResult('謝謝', '谢谢'))).toEqual({
      recognized: 2,
      total: 2,
      passed: true,
    })
    expect(checkWord('谢谢', 'zh', mandarinResult('谢谢', '謝謝'))).toMatchObject({ passed: true })
  })

  it('checks Chinese written in pinyin syllable by syllable', () => {
    expect(checkedParts('nǐ hǎo', 'zh')).toEqual(['nǐ', 'hǎo'])
    expect(checkWord('nǐ hǎo', 'zh', mandarinResult('nǐ hǎo', '你好'))).toMatchObject({
      total: 2,
      passed: true,
    })
  })

  it('finds a wrong sound in any flagged word, not only the first', () => {
    const error = (phones: { expected: string; heard: string; confidence: number }[]) => ({
      position: 0,
      word: 'x',
      expected: '',
      actual: '',
      actual_word: '',
      phone_distance: 1,
      confidence: 1,
      phones,
    })
    const flagged = {
      transcribe: 'think the',
      differences: {
        errors: [
          error([{ expected: 'ə', heard: 'i', confidence: 0.1 }]),
          error([{ expected: 'θ', heard: 's', confidence: 0.95 }]),
        ],
      },
    } as unknown as Parameters<typeof checkWord>[2]
    expect(checkWord('think the', 'en', flagged)).toMatchObject({
      unclearSound: 'θ',
      passed: false,
    })
  })

  it('never passes text with nothing to check', () => {
    expect(checkedParts('…', 'en')).toEqual([])
    expect(checkWord('…', 'en', result('…')).passed).toBe(false)
    expect(checkedParts('…', 'zh')).toEqual([])
  })
})
