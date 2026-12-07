import { renderToStaticMarkup } from 'react-dom/server'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { MemoryRouter } from 'react-router'
import { beforeAll, describe, expect, it } from 'vitest'
import type { AnalysisItem, TextAnalysisSuccess } from '@engclaw/ipc-contract'
import { i18nOptions } from '@engclaw/i18n'
import { AnalysisView, cardDraftOf, pieces, sectionsOf } from './analysis-view'

let i18n: ReturnType<typeof createInstance>
beforeAll(async () => {
  i18n = createInstance()
  await i18n.use(initReactI18next).init({ ...i18nOptions, ns: [...i18nOptions.ns], lng: 'en' })
})

const text = 'If I had known, I would have called it off.'
const item = (patch: Partial<AnalysisItem>, index: number) => ({
  kind: 'grammar' as const,
  span: null,
  text: '',
  title: 'Title',
  explanation: '',
  sentence: 0,
  ...patch,
  index,
})
const grammar = item(
  { span: { start: 0, end: 35 }, text: text.slice(0, 35), title: 'Third conditional' },
  0,
)
const off = item(
  { kind: 'phrasal_verb', span: { start: 29, end: 42 }, text: 'called it off', title: 'call off' },
  1,
)
const note = item({ kind: 'context', title: 'Regret' }, 2)

describe('marking the analysed words', () => {
  it('splits at every span edge and names the narrowest item first', () => {
    expect(pieces(text, 0, text.length, [grammar, off, note])).toEqual([
      { text: 'If I had known, I would have ', items: [0] },
      { text: 'called', items: [1, 0] },
      { text: ' it off', items: [1] },
      { text: '.', items: [] },
    ])
  })

  it('keeps to the sentence asked for', () => {
    expect(pieces(text, 16, text.length, [grammar])).toEqual([
      { text: 'I would have called', items: [0] },
      { text: ' it off.', items: [] },
    ])
  })
})

describe('sections', () => {
  it('groups idioms with phrasal verbs and leaves empty sections out', () => {
    expect(sectionsOf([grammar, off, note]).map((s) => [s.id, s.items.length])).toEqual([
      ['grammar', 1],
      ['idioms', 1],
      ['context', 1],
    ])
  })
})

const reply = (sentences: number, summary = ''): TextAnalysisSuccess => ({
  ok: true,
  language: 'en',
  analysis: {
    overview: { meaning: 'Meaning here', register: 'neutral', tone: 'regretful', usage: 'Usage' },
    sentences: Array.from({ length: sentences }, (_, n) => ({
      text,
      start: 0,
      end: text.length,
      translation: `Translation ${n}`,
    })),
    items: [grammar, off, note].map((i) => ({ ...i, index: undefined })),
    summary,
  },
})

const render = (r: TextAnalysisSuccess, compact = false) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <I18nextProvider i18n={i18n}>
        <AnalysisView reply={r} text={text} compact={compact} />
      </I18nextProvider>
    </MemoryRouter>,
  )

describe('AnalysisView', () => {
  it('shows the overview, the marked sentence and its sections', () => {
    const html = render(reply(1))
    expect(html).toContain('Meaning here')
    expect(html).toContain('Register: neutral')
    expect(html).toContain('Translation 0')
    expect(html.match(/data-testid="analysis-mark"/g)).toHaveLength(3)
    for (const name of ['Grammar', 'Idioms &amp; phrasal verbs', 'Context &amp; culture'])
      expect(html).toContain(name)
    expect(html).not.toContain('Vocabulary')
    expect(html).toContain('Ask the agent')
    expect(html).not.toContain('<details')
    // The phrasal verb can be saved as a flashcard; grammar and context notes cannot.
    expect(html.match(/data-testid="add-card"/g)).toHaveLength(1)
  })

  it('shows a paragraph as sentences to open, with its summary', () => {
    const html = render(reply(3, 'The gist'))
    expect(html).toContain('The gist')
    expect(html.match(/<details/g)).toHaveLength(3)
    // The first sentence starts open in the main window.
    expect(html.match(/<details open=""/g)).toHaveLength(1)
  })

  it('leaves the agent out and starts closed in the quick window', () => {
    const html = render(reply(2), true)
    expect(html).not.toContain('Ask the agent')
    expect(html).not.toContain('<details open=""')
  })
})

describe('cardDraftOf', () => {
  it('turns idioms, phrases and words into cards with their meaning and example', () => {
    expect(
      cardDraftOf({ ...off, explanation: 'cancel', example: 'They called the match off.' }, 'en'),
    ).toEqual({
      text: 'called it off',
      kind: 'phrase',
      language: 'en',
      meaning: 'cancel',
      note: 'call off',
      examples: [{ text: 'They called the match off.', translation: null, source: 'ai' }],
    })
    expect(
      cardDraftOf(item({ kind: 'idiom', text: 'break a leg', title: 'Break a leg' }, 0), 'en'),
    ).toMatchObject({
      kind: 'idiom',
      meaning: null,
      note: null,
    })
    expect(
      cardDraftOf(item({ kind: 'collocation', text: 'heavy', title: 'heavy rain' }, 0), 'en')?.kind,
    ).toBe('word')
    expect(cardDraftOf(grammar, 'en')).toBeNull()
    expect(cardDraftOf(note, 'en')).toBeNull()
    expect(cardDraftOf(item({ kind: 'idiom', text: '  ' }, 0), 'en')).toBeNull()
  })
})
