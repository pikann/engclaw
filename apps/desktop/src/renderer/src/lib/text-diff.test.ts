import { describe, expect, it } from 'vitest'
import { diffText } from './text-diff'

describe('highlighting a correction', () => {
  it('marks replaced and added words', () => {
    expect(diffText('I go to meeting.', 'I went to a meeting.', 'en')).toEqual([
      { kind: 'same', text: 'I ' },
      { kind: 'removed', text: 'go' },
      { kind: 'added', text: 'went' },
      { kind: 'same', text: ' to ' },
      { kind: 'added', text: 'a ' },
      { kind: 'same', text: 'meeting.' },
    ])
  })

  it('returns one unchanged part for identical text', () => {
    expect(diffText('All good.', 'All good.', 'en')).toEqual([{ kind: 'same', text: 'All good.' }])
  })

  it('marks only the changed words in text written without spaces', () => {
    const parts = diffText('我昨天去公园玩了很高兴。', '我昨天去公园玩得很高兴。', 'zh-CN')
    expect(
      parts
        .filter((p) => p.kind === 'removed')
        .map((p) => p.text)
        .join(''),
    ).toContain('了')
    expect(
      parts
        .filter((p) => p.kind === 'added')
        .map((p) => p.text)
        .join(''),
    ).toContain('得')
    expect(parts.find((p) => p.kind === 'same')!.text.startsWith('我昨天去公园')).toBe(true)
  })

  it.each([
    ['', 'new'],
    ['old', ''],
    ['one two three', 'three two one'],
    ['Tôi đi học hôm qua', 'Hôm qua tôi đã đi học.'],
  ])('can rebuild both texts: %s → %s', (before, after) => {
    const parts = diffText(before, after, 'vi')
    const join = (skip: string) =>
      parts
        .filter((p) => p.kind !== skip)
        .map((p) => p.text)
        .join('')
    expect(join('added')).toBe(before)
    expect(join('removed')).toBe(after)
  })

  it('copes with the longest input', () => {
    const before = 'This are a sentence. '.repeat(238)
    const after = before.replaceAll('are', 'is')
    const parts = diffText(before, after, 'en')
    expect(parts.filter((p) => p.kind === 'added')).toHaveLength(238)
  })
})
