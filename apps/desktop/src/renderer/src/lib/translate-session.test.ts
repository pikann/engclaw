import { describe, expect, it, vi } from 'vitest'
import type {
  TextAnalysisRequest,
  TextAnalysisResult,
  TranslateRequest,
  TranslateResult,
} from '@engclaw/ipc-contract'
import {
  createTranslateSession,
  dictionaryLanguage,
  languageLabel,
  selectedWord,
  textDirection,
  translationCard,
} from './translate-session'

const done = (sourceLanguage: string | null = 'en', sameLanguage = false): TranslateResult => ({
  ok: true,
  sourceLanguage,
  sameLanguage,
  result: { kind: 'options', fallback: false, options: [{ label: 'a', text: 'b', note: '' }] },
})

function memory(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
  }
}

const analysed: Extract<TextAnalysisResult, { ok: true }> = {
  ok: true,
  language: 'en',
  analysis: {
    overview: { meaning: 'Xin chào', register: '', tone: '', usage: '' },
    sentences: [{ text: 'Hello', start: 0, end: 5, translation: 'Xin chào' }],
    items: [],
    summary: '',
  },
}

function setup(
  reply: TranslateResult = done(),
  storage = memory(),
  analysis: TextAnalysisResult = analysed,
) {
  const run = vi.fn<(r: TranslateRequest) => Promise<TranslateResult>>().mockResolvedValue(reply)
  const cancel = vi.fn(() => Promise.resolve(null))
  const analyze = vi
    .fn<(r: TextAnalysisRequest) => Promise<TextAnalysisResult>>()
    .mockResolvedValue(analysis)
  const cancelAnalyze = vi.fn(() => Promise.resolve(null))
  const session = createTranslateSession({ run, cancel, analyze, cancelAnalyze }, storage, 'vi')
  return { session, run, cancel, analyze, cancelAnalyze, storage }
}

describe('translate session', () => {
  it('starts with auto-detect into the app language', () => {
    expect(setup().session.get()).toMatchObject({ source: 'auto', target: 'vi', phase: 'idle' })
  })

  it('sends the text with its context and keeps both afterwards', async () => {
    const { session, run } = setup()
    session.setText('  Looks good to me.  ')
    session.setContext(' A GitHub PR comment ')
    await session.submit()
    expect(run.mock.calls[0]![0]).toMatchObject({
      text: 'Looks good to me.',
      context: 'A GitHub PR comment',
      source: 'auto',
      target: 'vi',
    })
    expect(session.get()).toMatchObject({
      phase: 'done',
      text: '  Looks good to me.  ',
      context: ' A GitHub PR comment ',
    })
  })

  it.each(['', '   ', 'a'.repeat(5001)])('does not run an unusable text', async (text) => {
    const { session, run } = setup()
    session.setText(text)
    await session.submit()
    expect(run).not.toHaveBeenCalled()
  })

  it('keeps the text on an error and can run again', async () => {
    const { session } = setup({ ok: false, code: 'RATE_LIMIT' })
    session.setText('Hello')
    await session.submit()
    expect(session.get()).toMatchObject({ phase: 'error', error: 'RATE_LIMIT', text: 'Hello' })
  })

  it('treats a failed call as an error', async () => {
    const { session, run } = setup()
    run.mockRejectedValueOnce(new Error('ipc'))
    session.setText('Hello')
    await session.submit()
    expect(session.get()).toMatchObject({ phase: 'error', error: 'FAILED' })
  })

  it('cancels, and ignores a reply that arrives afterwards', async () => {
    const { session, run, cancel } = setup()
    let finish!: (r: TranslateResult) => void
    run.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    session.setText('Hello')
    const running = session.submit()
    expect(session.get().phase).toBe('running')
    session.cancel()
    finish(done())
    await running
    expect(cancel).toHaveBeenCalledWith(run.mock.calls[0]![0].requestId)
    expect(session.get()).toMatchObject({ phase: 'idle', result: null })
  })

  it('runs again when the detected language is overridden', async () => {
    const { session, run } = setup()
    session.setText('Hello')
    await session.submit()
    await session.setSource('fr')
    expect(run).toHaveBeenCalledTimes(2)
    expect(run.mock.calls[1]![0].source).toBe('fr')
  })

  it('does not run on a language choice before anything was run', async () => {
    const { session, run } = setup()
    session.setText('Hello')
    await session.setSource('fr')
    session.setTarget('de')
    expect(run).not.toHaveBeenCalled()
  })

  it('does not run on a new target, so no tokens are spent unasked', async () => {
    const { session, run } = setup()
    session.setText('Hello')
    await session.submit()
    session.setTarget('de')
    expect(run).toHaveBeenCalledTimes(1)
    expect(session.get()).toMatchObject({ phase: 'done', target: 'de' })
  })

  it('does not run again on a language choice once the text has changed', async () => {
    const { session, run } = setup()
    session.setText('Hello')
    await session.submit()
    session.setText('Hello there')
    await session.setSource('fr')
    expect(run).toHaveBeenCalledTimes(1)
  })

  /** A run that stays unanswered until `finish` is called. */
  function running() {
    const parts = setup()
    let finish!: (r: TranslateResult) => void
    parts.run.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    parts.session.setText('Hello')
    const first = parts.session.submit()
    return { ...parts, first, finish: () => (finish(done()), first) }
  }

  it('runs again with the new source when it is changed during a run', async () => {
    const { session, run, cancel, finish } = running()
    await session.setSource('fr')
    await finish()
    expect(cancel).toHaveBeenCalledWith(run.mock.calls[0]![0].requestId)
    expect(run).toHaveBeenCalledTimes(2)
    expect(session.get()).toMatchObject({ phase: 'done', ran: { source: 'fr' } })
  })

  it.each(['setTarget', 'swap'] as const)(
    'drops a run whose pair is no longer chosen (%s)',
    async (change) => {
      const { session, run, cancel, finish } = running()
      if (change === 'swap') {
        // Swapping needs a known source: choosing one starts the run that is then dropped.
        run.mockReturnValueOnce(new Promise(() => {}))
        void session.setSource('fr')
        session.swap()
      } else session.setTarget('de')
      await finish()
      expect(cancel).toHaveBeenCalled()
      expect(session.get()).toMatchObject({ phase: 'idle', result: null })
    },
  )

  const saved = {
    kind: 'translation' as const,
    id: '1',
    createdAt: 1,
    text: 'Old',
    context: '',
    source: 'auto',
    target: 'de',
    result: done() as Extract<TranslateResult, { ok: true }>,
  }

  it('sets typed text aside when a saved result is opened, and brings it back', () => {
    const { session } = setup()
    session.setText('Not sent yet')
    session.setContext('A social media post')
    session.show(saved)
    expect(session.get().draft).toMatchObject({ text: 'Not sent yet' })
    // Looking at another saved result keeps the same draft.
    session.show({ ...saved, id: '2', text: 'Older' })
    session.restoreDraft()
    expect(session.get()).toMatchObject({
      text: 'Not sent yet',
      context: 'A social media post',
      source: 'auto',
      target: 'vi',
      phase: 'idle',
      result: null,
      draft: null,
    })
  })

  it('has nothing to set aside when the box is empty or its text was already run', async () => {
    const { session } = setup()
    session.show(saved)
    expect(session.get().draft).toBeNull()
    session.setText('Hello')
    await session.submit()
    session.show(saved)
    expect(session.get().draft).toBeNull()
  })

  it('forgets the draft once something else is run', async () => {
    const { session } = setup()
    session.setText('Not sent yet')
    session.show(saved)
    await session.submit()
    expect(session.get().draft).toBeNull()
  })

  it('swaps using the detected language', async () => {
    const { session } = setup()
    expect(session.canSwap()).toBe(false)
    session.setText('Hello')
    await session.submit()
    session.swap()
    expect(session.get()).toMatchObject({ source: 'vi', target: 'en' })
  })

  it('remembers the last pair', () => {
    const { session, storage } = setup()
    void session.setSource('ja')
    session.setTarget('en')
    expect(setup(done(), storage).session.get()).toMatchObject({ source: 'ja', target: 'en' })
  })

  it('ignores a damaged saved pair', () => {
    const storage = memory({ 'engclaw.translate.pair': '{"source":4}' })
    expect(setup(done(), storage).session.get()).toMatchObject({ source: 'auto', target: 'vi' })
  })

  it('shows a saved result without calling the provider', () => {
    const { session, run } = setup()
    session.show({
      kind: 'translation',
      id: '1',
      createdAt: 1,
      text: 'Old',
      context: 'A social media post',
      source: 'auto',
      target: 'de',
      result: done() as Extract<TranslateResult, { ok: true }>,
    })
    expect(session.get()).toMatchObject({
      text: 'Old',
      context: 'A social media post',
      target: 'de',
      phase: 'done',
    })
    expect(run).not.toHaveBeenCalled()
  })
})

describe('a selection in the source text', () => {
  it.each([
    ['Read the report today', 9, 15, 'report', 9],
    ['Read the report today', 8, 16, 'report', 9],
    ['Please look after it', 7, 17, 'look after', 7],
    ['“Bank”, she said', 0, 7, 'bank', 1],
  ])('looks up "%s" from %i to %i as %s', (text, from, to, word, at) => {
    expect(selectedWord(text, from, to)).toEqual({ word, at })
  })

  it.each([
    ['nothing', 3, 3],
    ['... !!', 0, 6],
    ['one two three four', 0, 18],
    ['first\nsecond', 0, 12],
    ['a'.repeat(41), 0, 41],
  ])('offers nothing for %j', (text, from, to) => {
    expect(selectedWord(text, from, to)).toBeNull()
  })
})

describe('languages', () => {
  it.each([
    ['en', 'en'],
    ['en-GB', 'en'],
    ['zh-CN', 'zh'],
    ['zh-TW', 'zh'],
    ['ja', null],
    ['vi', null],
    [null, null],
  ])('offers the dictionary for %s as %s', (tag, expected) => {
    expect(dictionaryLanguage(tag)).toBe(expected)
  })

  it.each([
    ['ar', 'x', 'rtl'],
    ['fa', 'x', 'rtl'],
    ['he', 'x', 'rtl'],
    ['ur', 'x', 'rtl'],
    ['ps', 'x', 'rtl'],
    ['vi', 'x', 'ltr'],
    ['zh-CN', 'x', 'ltr'],
    [null, '“مرحبا” she said', 'rtl'],
    [null, '123 שלום', 'rtl'],
    [null, 'Hello مرحبا', 'ltr'],
  ])('lays out %s text %s as %s', (tag, text, expected) => {
    expect(textDirection(tag, text)).toBe(expected)
  })

  it('names languages inside and outside the list', () => {
    expect(languageLabel('vi', 'en')).toBe('Tiếng Việt')
    expect(languageLabel('km', 'en')).toBe('Khmer')
  })
})

describe('analysing in the translate session', () => {
  it('sends the text, context and chosen language, explained in the app language', async () => {
    const { session, analyze, run } = setup()
    session.setText('  Hello  ')
    session.setContext('A chat')
    await session.analyze()
    expect(run).not.toHaveBeenCalled()
    expect(analyze.mock.calls[0]![0]).toMatchObject({
      text: 'Hello',
      context: 'A chat',
      language: 'auto',
      appLanguage: 'vi',
    })
    expect(session.get()).toMatchObject({
      mode: 'analyze',
      analysis: { phase: 'done', result: analysed, ran: { text: 'Hello', language: 'auto' } },
    })
  })

  it('switches back to translating when Translate is run', async () => {
    const { session } = setup()
    session.setText('Hello')
    await session.analyze()
    await session.submit()
    expect(session.get().mode).toBe('translate')
    // The analysis stays, to come back to.
    session.setMode('analyze')
    expect(session.get().analysis.phase).toBe('done')
  })

  it.each(['', 'a'.repeat(2001)])('does not analyse an unusable text', async (text) => {
    const { session, analyze } = setup()
    session.setText(text)
    await session.analyze()
    expect(analyze).not.toHaveBeenCalled()
  })

  it('keeps the error code', async () => {
    const { session } = setup(done(), memory(), { ok: false, code: 'BAD_OUTPUT' })
    session.setText('Hello')
    await session.analyze()
    expect(session.get().analysis).toMatchObject({ phase: 'error', error: 'BAD_OUTPUT' })
  })

  it('can be cancelled', async () => {
    const { session, analyze, cancelAnalyze } = setup()
    analyze.mockReturnValue(new Promise(() => undefined))
    session.setText('Hello')
    void session.analyze()
    expect(session.get().analysis.phase).toBe('running')
    session.cancelAnalysis()
    expect(cancelAnalyze).toHaveBeenCalledWith(analyze.mock.calls[0]![0].requestId)
    expect(session.get().analysis.phase).toBe('idle')
  })

  it('opens a saved analysis without a request, keeping typed text aside', () => {
    const { session, analyze } = setup()
    session.setText('Not sent yet')
    session.show({
      kind: 'analysis',
      id: 'a',
      createdAt: 1,
      text: 'Hello',
      context: '',
      source: 'en',
      target: 'vi',
      result: analysed,
    })
    expect(analyze).not.toHaveBeenCalled()
    expect(session.get()).toMatchObject({
      mode: 'analyze',
      text: 'Hello',
      source: 'en',
      draft: { text: 'Not sent yet' },
      analysis: { phase: 'done', result: analysed, ran: { text: 'Hello', language: 'en' } },
    })
  })
})

describe('handing a result to another window', () => {
  it('gives the analysis or translation on screen, and nothing before a result', async () => {
    const { session } = setup()
    expect(session.shown()).toBeNull()
    session.setText('Hello')
    await session.analyze()
    expect(session.shown()).toEqual({
      kind: 'analysis',
      text: 'Hello',
      context: '',
      source: 'auto',
      target: 'vi',
      result: analysed,
    })
    await session.submit()
    expect(session.shown()).toMatchObject({ kind: 'translation', text: 'Hello', target: 'vi' })
  })

  it('shows what it was given in another session', async () => {
    const { session } = setup()
    session.setText('Hello')
    await session.analyze()
    const other = setup().session
    other.show(session.shown()!)
    expect(other.get()).toMatchObject({
      mode: 'analyze',
      text: 'Hello',
      analysis: { phase: 'done' },
    })
  })
})

describe('translationCard', () => {
  const ran = { text: 'break the ice', source: 'auto', target: 'vi' }
  it('makes the learning-language side the card and the other its meaning', () => {
    expect(translationCard(ran, 'en', 'en', { text: 'phá vỡ sự ngượng ngùng' })).toEqual({
      text: 'break the ice',
      meaning: 'phá vỡ sự ngượng ngùng',
      example: null,
    })
    expect(
      translationCard({ text: 'xin chào', source: 'vi', target: 'en-US' }, 'vi', 'en', {
        text: 'hello',
      }),
    ).toEqual({ text: 'hello', meaning: 'xin chào', example: null })
    expect(
      translationCard(ran, 'en', 'en', { text: 'x', example: ' Let me break the ice. ' })?.example,
    ).toBe('Let me break the ice.')
  })
  it('offers nothing outside the learning language or for long text', () => {
    expect(
      translationCard({ text: 'bonjour', source: 'fr', target: 'vi' }, 'fr', 'en', {
        text: 'xin chào',
      }),
    ).toBeNull()
    expect(translationCard({ ...ran, text: 'a '.repeat(80) }, 'en', 'en', { text: 'y' })).toBeNull()
    expect(translationCard(ran, 'en', 'zh', { text: 'y' })).toBeNull()
  })
})
