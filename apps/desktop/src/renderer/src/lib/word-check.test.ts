import { describe, expect, it } from 'vitest'
import { checkedParts, checkWord } from '@/lib/word-check'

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
    expect(checkWord('你好', 'zh', result('你好。'))).toEqual({
      recognized: 2,
      total: 2,
      passed: true,
    })
    expect(checkWord('谢谢你', 'zh', result('谢谢'))).toMatchObject({
      recognized: 2,
      total: 3,
      passed: false,
    })
  })

  it('never passes text with nothing to check', () => {
    expect(checkedParts('…', 'en')).toEqual([])
    expect(checkWord('…', 'en', result('…')).passed).toBe(false)
    expect(checkedParts('ni hao', 'zh')).toEqual([])
  })
})
