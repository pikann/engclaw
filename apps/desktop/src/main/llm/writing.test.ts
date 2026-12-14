import { describe, expect, it, vi } from 'vitest'
import { WRITING_MAX_CHARS, WritingFeedback } from '@engclaw/ipc-contract'
import type { FetchLike, ProviderConfig } from './provider'
import { WritingCoach, type WritingInput } from './writing'

const config: ProviderConfig = {
  baseUrl: 'https://example.com/v1',
  model: 'test-model',
  apiKey: 'secret-key',
  headers: [],
}

function completion(content: string, finishReason = 'stop'): Response {
  return Response.json({
    id: 'writing',
    created: 0,
    model: config.model,
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finishReason }],
  })
}

const input: WritingInput = {
  type: 'task2',
  question: 'Should cities ban cars?',
  figure: 'ignored unless Academic Task 1',
  text: 'I think cars is bad. Many cars is loud.',
}

const criterion = (band: number) => ({ band, strengths: 'good', improve: 'more' })
const reply = (patch: Record<string, unknown> = {}) =>
  JSON.stringify({
    criteria: {
      task: criterion(5),
      coherence: criterion(6),
      lexical: criterion(6),
      grammar: criterion(5),
    },
    corrections: [
      { quote: 'cars is', fix: 'cars are', category: 'grammar', reason: 'Plural.' },
      { quote: 'cars is', fix: 'cars are', category: 'grammar', reason: 'Plural again.' },
      { quote: 'not in the text', fix: 'x', category: 'made-up', reason: 'Lost quote.' },
      { quote: 'bad', fix: 'bad', category: 'grammar', reason: 'No change.' },
    ],
    priorities: ['Agreement', '', 'Ideas', 'Linking', 'Extra'],
    overall: 9,
    ...patch,
  })

function setup(...replies: (Response | Error)[]) {
  const fetch = vi.fn<FetchLike>()
  for (const r of replies) {
    if (r instanceof Error) fetch.mockRejectedValueOnce(r)
    else fetch.mockResolvedValueOnce(r)
  }
  const coach = new WritingCoach({ loadConfig: () => config, fetch })
  const sent = () => JSON.parse(String(fetch.mock.calls[0]![1].body)) as Record<string, unknown>
  return { coach, fetch, sent }
}

describe('WritingCoach.check', () => {
  it('scores, computes the overall band and places each correction', async () => {
    const { coach, sent } = setup(completion(reply()))
    const result = await coach.check('r1', input, 'vi')
    if (!result.ok) throw new Error(result.code)
    const feedback = WritingFeedback.parse(result.feedback)
    expect(feedback.overall).toBe(5.5)
    expect(feedback.words).toBe(9)
    expect(feedback.priorities).toEqual(['Agreement', 'Ideas', 'Linking'])
    expect(feedback.corrections.map((c) => c.span)).toEqual([
      { start: 8, end: 15 },
      { start: 26, end: 33 },
      null,
    ])
    expect(feedback.corrections[2]!.category).toBe('grammar')
    expect(sent()['max_tokens']).toBe(6000)
    const messages = JSON.stringify(sent()['messages'])
    expect(messages).toContain('Vietnamese')
    expect(messages).not.toContain('ignored unless Academic')
  })

  it('gives free writing corrections and no score', async () => {
    const { coach } = setup(completion(reply()))
    const result = await coach.check('r1', { ...input, type: 'free' }, 'en')
    expect(result).toMatchObject({ ok: true, feedback: { criteria: null, overall: null } })
  })

  it('sends the figure description for Academic Task 1', async () => {
    const { coach, sent } = setup(completion(reply()))
    await coach.check('r1', { ...input, type: 'academic_task1', figure: 'A bar chart.' }, 'en')
    expect(JSON.stringify(sent()['messages'])).toContain('A bar chart.')
  })

  it('retries once, then reports unreadable output', async () => {
    const bad = () => completion(reply({ criteria: { task: criterion(12) } }))
    const { coach, fetch } = setup(bad(), bad())
    expect(await coach.check('r1', input, 'en')).toEqual({ ok: false, code: 'BAD_OUTPUT' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reports a cut-off reply', async () => {
    const { coach } = setup(completion('{"criteria":', 'length'))
    expect(await coach.check('r1', input, 'en')).toEqual({ ok: false, code: 'CUT_OFF' })
  })

  it('reports the allowance running out', async () => {
    const { coach } = setup(
      new Response(JSON.stringify({ error: { code: 'QUOTA_EXCEEDED' } }), { status: 402 }),
    )
    expect(await coach.check('r1', input, 'en')).toMatchObject({ ok: false, code: 'QUOTA' })
  })

  it('refuses text that is too long before calling anyone', async () => {
    const { coach, fetch } = setup()
    const long = { ...input, text: 'a'.repeat(WRITING_MAX_CHARS + 1) }
    expect(await coach.check('r1', long, 'en')).toEqual({ ok: false, code: 'TOO_LONG' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('says when no provider is set up', async () => {
    const coach = new WritingCoach({ loadConfig: () => null, fetch: vi.fn<FetchLike>() })
    expect(await coach.check('r1', input, 'en')).toEqual({ ok: false, code: 'NO_PROVIDER' })
  })

  it('can be cancelled', async () => {
    const fetch = vi.fn<FetchLike>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    const coach = new WritingCoach({ loadConfig: () => config, fetch })
    const pending = coach.check('r1', input, 'en')
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    coach.cancel('r1')
    expect(await pending).toEqual({ ok: false, code: 'CANCELLED' })
  })
})

describe('WritingCoach.rewrite and question', () => {
  it('returns the improved text', async () => {
    const { coach } = setup(completion('{"rewrite":"I believe cars are harmful."}'))
    expect(await coach.rewrite('r1', input)).toEqual({
      ok: true,
      rewrite: 'I believe cars are harmful.',
    })
  })

  it('writes a question about the topic', async () => {
    const { coach, sent } = setup(completion('{"question":"Is tourism good?"}'))
    expect(await coach.question({ requestId: 'q', type: 'task2', topic: 'tourism' })).toEqual({
      ok: true,
      question: 'Is tourism good?',
    })
    expect(JSON.stringify(sent()['messages'])).toContain('tourism')
  })
})
