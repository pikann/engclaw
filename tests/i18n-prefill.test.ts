import { describe, expect, it, vi } from 'vitest'
import { checkLocale } from '../packages/i18n/src/check'
import {
  buildPrompt,
  parseGlossary,
  planPrefill,
  prefill,
  unflatten,
  type Translator,
} from '../packages/i18n/src/prefill'

const en = {
  hello: 'Hello {{name}}',
  save: 'Save',
  word_one: '{{count}} word',
  word_other: '{{count}} words',
  tip: 'Put the tip of your tongue behind your teeth.',
  sound: '/ʃ/',
  group: { done: 'Done' },
}

/** A fake service: "tr:" + text, one entry per needed form. */
const fake: Translator = async ({ items }) =>
  Object.fromEntries(
    items.map((i) => [
      i.id,
      Object.fromEntries(
        i.need.map((f) => [f, `tr:${i.source[f] ?? i.source['other'] ?? i.source['plain']}`]),
      ),
    ]),
  )

describe('machine pre-fill', () => {
  it('fills only missing strings and never overwrites a human translation', async () => {
    const result = await prefill({
      tag: 'vi',
      source: en,
      locale: { save: 'Lưu (human)' },
      translator: fake,
    })
    expect(result.flat['save']).toBe('Lưu (human)')
    expect(result.flat['hello']).toBe('tr:Hello {{name}}')
    expect(result.filled).not.toContain('save')
    expect(result.flat['group.done']).toBe('tr:Done')
  })

  it('fills an empty string but leaves a partly translated plural group alone', async () => {
    const empty = await prefill({ tag: 'en', source: en, locale: { save: '' }, translator: fake })
    expect(empty.filled).toContain('save')
    const partial = planPrefill('ru', en, { word_one: 'слово' })
    expect(partial.items.map((i) => i.id)).not.toContain('word')
    expect(partial.skipped.some((s) => s.id === 'word')).toBe(true)
  })

  it("asks for the language's plural categories", async () => {
    const seen = vi.fn(fake)
    const result = await prefill({ tag: 'ru', source: en, locale: {}, translator: seen })
    expect(
      Object.keys(result.flat)
        .filter((k) => k.startsWith('word_'))
        .sort(),
    ).toEqual(['word_few', 'word_many', 'word_one', 'word_other'])
    const vi2 = await prefill({ tag: 'vi', source: en, locale: {}, translator: fake })
    expect(Object.keys(vi2.flat).filter((k) => k.startsWith('word_'))).toEqual([
      'word_one',
      'word_other',
    ])
  })

  it('leaves mouth and tongue instructions and symbol-only strings in English', async () => {
    const result = await prefill({ tag: 'vi', source: en, locale: {}, translator: fake })
    expect(result.flat['tip']).toBeUndefined()
    expect(result.flat['sound']).toBeUndefined()
    expect(result.skipped.map((s) => s.id)).toEqual(expect.arrayContaining(['tip', 'sound']))
  })

  it('rejects answers that lose a placeholder or a form, and keeps English', async () => {
    const bad: Translator = async () => ({
      hello: { plain: 'Xin chào' },
      word: { one: 'từ', other: 'từ' },
    })
    const result = await prefill({ tag: 'vi', source: en, locale: {}, translator: bad })
    expect(result.rejected.map((r) => r.id).sort()).toEqual(['group.done', 'hello', 'save'])
    expect(result.flat['hello']).toBeUndefined()
    expect(result.flat['word_other']).toBe('từ')
  })

  it('produces output that passes the locale checks', async () => {
    for (const tag of ['vi', 'ru', 'ar']) {
      const result = await prefill({ tag, source: en, locale: {}, translator: fake })
      expect(checkLocale(tag, en, unflatten(result.flat)).problems, tag).toEqual([])
    }
  })

  it('works in batches', async () => {
    const spy = vi.fn(fake)
    await prefill({ tag: 'vi', source: en, locale: {}, translator: spy, batchSize: 2 })
    expect(spy.mock.calls.length).toBeGreaterThan(1)
  })

  it('applies the glossary: read-only terms are kept, targets are required', () => {
    const glossary = parseGlossary(
      'source,target,explanation,flags\nEngclaw,Engclaw,Product name.,read-only\ndeck,bộ thẻ,"A set of flashcards, not a boat deck.",\n',
    )
    expect(glossary).toHaveLength(2)
    expect(glossary[0]).toMatchObject({ source: 'Engclaw', readOnly: true })
    expect(glossary[1]).toMatchObject({ source: 'deck', target: 'bộ thẻ' })
    const { system } = buildPrompt({ tag: 'vi', items: [], glossary }, 'Vietnamese')
    expect(system).toContain('"Engclaw": keep exactly as is')
    expect(system).toContain('"deck" -> "bộ thẻ"')
    expect(system).toContain('{{placeholder}}')
  })
})
