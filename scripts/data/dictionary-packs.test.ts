import { describe, expect, it } from 'vitest'
import {
  ENGLISH_TARGETS,
  MandarinSpellings,
  PackBuilder,
  commonWords,
  definitions,
  inflections,
  parseCedictLine,
  passes,
  translations,
} from './dictionary-packs'

const pick = (...languages: string[]) =>
  ENGLISH_TARGETS.filter((t) => languages.includes(t.language))

describe('dictionary pack rules', () => {
  it('takes real definitions and leaves out pointers to other forms', () => {
    expect(
      definitions({
        pos: 'noun',
        senses: [
          { glosses: ['Nước.'] },
          { glosses: ['plural of x'], tags: ['form-of'] },
          { glosses: ['x'], form_of: [{}] },
          { glosses: [' '] },
        ],
      }),
    ).toEqual([{ pos: 'n', definition: 'Nước.' }])
  })

  it('groups translations by the English sense and splits Serbo-Croatian by script', () => {
    const found = translations(
      {
        pos: 'noun',
        translations: [
          { code: 'vi', word: 'nước', sense: 'liquid' },
          { code: 'vi', word: 'thủy', sense: 'liquid' },
          { code: 'sh', word: 'вода', sense: 'liquid' },
          { code: 'sh', word: 'voda', sense: 'liquid' },
          { code: 'xx', word: 'no' },
        ],
        senses: [{ translations: [{ code: 'vi', word: 'nước tiểu' }] }],
      },
      pick('vi', 'sr', 'hr'),
    )
    expect(found.get('vi')!.map((s) => s.definition)).toEqual(['nước, thủy (liquid)', 'nước tiểu'])
    expect(found.get('sr')![0]!.definition).toBe('вода (liquid)')
    expect(found.get('hr')![0]!.definition).toBe('voda (liquid)')
  })

  it('keeps everyday inflections only', () => {
    expect(
      inflections({
        word: 'go',
        forms: [
          { form: 'went', tags: ['past'] },
          { form: 'goeth', tags: ['archaic', 'present'] },
          { form: 'no-table-tags', tags: ['table-tags'] },
          { form: 'go', tags: ['present'] },
        ],
      }),
    ).toEqual(['went'])
  })

  it('gives Mandarin entries both scripts and numbered pinyin', () => {
    const line = parseCedictLine('學習 学习 [xue2 xi2] /apprendre/étudier/')!
    const spellings = new MandarinSpellings()
    spellings.add(line)
    expect(spellings.headword('學習')).toBe('学习')
    expect(spellings.spelling('学习')).toEqual({ forms: ['學習'], readings: ['xue2 xi2'] })
    expect(parseCedictLine('# comment')).toBeNull()
  })

  it('merges sources without repeating a sense, in a stable order', () => {
    const pack = new PackBuilder()
    pack.add('water', [{ pos: 'n', definition: 'a' }], ['waters'])
    pack.add('water', [
      { pos: 'n', definition: 'a' },
      { pos: 'n', definition: 'b' },
    ])
    pack.add('apple', [{ pos: 'n', definition: 'c' }])
    pack.add('empty', [])
    const entries = [...pack.entries()]
    expect(entries.map((e) => e.word)).toEqual(['apple', 'water'])
    expect(entries[1]).toMatchObject({ forms: ['waters'] })
    expect(entries[1]!.content).toHaveLength(2)
    expect(pack.coverage(['water', 'fire'])).toBe(0.5)
  })

  it('applies the agreed bar', () => {
    expect(passes('en', 0.7)).toBe(true)
    expect(passes('en', 0.699)).toBe(false)
    expect(passes('zh', 0.6)).toBe(true)
    expect(commonWords('Water 9\nzzz 5\nfire 1', (w) => w !== 'zzz')).toEqual(['water', 'fire'])
  })
})
