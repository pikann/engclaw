import Database from 'better-sqlite3'
import { APICallError, type LanguageModel } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import type { AgentEvent, SpeechSummary } from '@engclaw/ipc-contract'
import { migrate } from '../store/migrations'
import { AgentStore } from '../store/agent'
import { AgentService } from './service'
import { SYSTEM_PROMPT } from './persona'
import { scriptedModel, text, toolCalls } from './test-model'

const cfg = { baseUrl: 'https://api.example.com/v1', model: 'm', apiKey: 'k', headers: [] }

function setup(model: LanguageModel, config: typeof cfg | null = cfg) {
  const db = new Database(':memory:')
  migrate(db)
  const store = new AgentStore(db)
  const events: AgentEvent[] = []
  let n = 0
  const service = new AgentService({
    store,
    config: () => config,
    fetchFn: () => Promise.reject(new Error('unused')),
    emit: (e) => events.push(e),
    modelFor: () => model,
    newId: () => `id${++n}`,
  })
  return { service, store, events }
}
const replying = (reply: string) => scriptedModel([text(...reply.split(/(?<= )/))])

/** `[role, text]` for every non-tool message the model was sent. */
const sent = (call: { prompt: { role: string; content: unknown }[] }): [string, string][] =>
  call.prompt.map((m) => [
    m.role,
    typeof m.content === 'string'
      ? m.content
      : (m.content as { type: string; text?: string }[]).map((p) => p.text ?? '').join(''),
  ])

describe('AgentService', () => {
  it('streams deltas, then persists the exchange and emits done', async () => {
    const { model, calls } = replying('Sounds fun. What did you eat?')
    const { service, events } = setup(model)
    const res = service.send({ text: 'I went out' })
    expect(res).toEqual({ ok: true, conversationId: 'id1', requestId: 'id2', messageId: 1 })
    await service.idle
    expect(events.filter((e) => e.type === 'delta').length).toBeGreaterThan(1)
    expect(events.at(-1)).toEqual({
      type: 'done',
      requestId: 'id2',
      conversationId: 'id1',
      text: 'Sounds fun. What did you eat?',
      cards: [],
    })
    expect(service.messages('id1').map((m) => [m.role, m.text])).toEqual([
      ['user', 'I went out'],
      ['assistant', 'Sounds fun. What did you eat?'],
    ])
    expect(sent(calls[0]!)[0]).toEqual(['system', SYSTEM_PROMPT])
  })

  it('sends earlier turns of the same conversation to the model', async () => {
    const { model, calls } = replying('Okay.')
    const { service } = setup(model)
    service.send({ text: 'one' })
    await service.idle
    service.send({ conversationId: 'id1', text: 'two' })
    await service.idle
    expect(sent(calls[1]!)).toEqual([
      ['system', SYSTEM_PROMPT],
      ['user', 'one'],
      ['assistant', 'Okay.'],
      ['user', 'two'],
    ])
  })

  it('lists conversations newest first, titled by the first thing the learner said', async () => {
    const { service, store } = setup(replying('Nice.').model)
    store.create('empty', 1)
    store.create('a', 2)
    store.append('a', 'user', '  Hello   there, how are you today?  ', 3)
    store.create('b', 4)
    store.append('b', 'user', 'I like mangoes', 5)
    expect(service.conversations()).toEqual([
      { id: 'b', title: 'I like mangoes', updatedAt: 5 },
      { id: 'a', title: 'Hello there, how are you today?', updatedAt: 3 },
    ])
  })

  it('collects show_card calls, persists the cards with the reply, and returns bad ones to the model', async () => {
    const { model, calls } = scriptedModel([
      toolCalls(
        {
          id: 'a',
          name: 'show_card',
          input: { type: 'vocabulary', word: 'market', meaning: 'a place to buy food' },
        },
        {
          id: 'b',
          name: 'show_card',
          input: { type: 'vocabulary', word: '<b>x</b>', meaning: 'bad' },
        },
        { id: 'c', name: 'show_card', input: { type: 'bogus' } },
      ),
      text('A market is a place to shop.'),
    ])
    const { service, events } = setup(model)
    service.send({ text: 'what is a market' })
    await service.idle
    const card = { type: 'vocabulary', word: 'market', meaning: 'a place to buy food' }
    expect(events.at(-1)).toMatchObject({ type: 'done', cards: [card] })
    expect(service.messages('id1').at(-1)).toMatchObject({ role: 'assistant', cards: [card] })
    const results = calls[1]!.prompt
      .filter((m) => m.role === 'tool')
      .flatMap((m) => m.content as { output: { value: unknown } }[])
      .map((p) => String(p.output.value))
    expect(results).toHaveLength(3)
    expect(results[0]).toContain('shown')
    expect(results[1]).toContain('invalid arguments')
    expect(results[2]).toContain('invalid arguments')
  })

  it('refuses without a provider, for unknown conversations, and while busy', async () => {
    expect(setup(replying('x').model, null).service.send({ text: 'hi' })).toEqual({
      ok: false,
      code: 'NO_PROVIDER',
    })
    const { service } = setup(replying('x').model)
    expect(service.send({ conversationId: 'nope', text: 'hi' })).toEqual({
      ok: false,
      code: 'NOT_FOUND',
    })
    service.send({ text: 'a' })
    expect(service.send({ text: 'b' })).toEqual({ ok: false, code: 'BUSY' })
    await service.idle
    expect(service.send({ text: 'c' }).ok).toBe(true)
  })

  it('cancels mid-stream: stops deltas, emits cancelled, keeps no partial reply', async () => {
    const { model } = replying('Hello there friend')
    const { service, events } = setup(model)
    const res = service.send({ text: 'hi' })
    if (!res.ok) throw new Error('send failed')
    service.cancel(res.requestId)
    await service.idle
    expect(events.map((e) => e.type)).toEqual(['cancelled'])
    expect(service.messages(res.conversationId).map((m) => m.role)).toEqual(['user'])
    expect(service.send({ conversationId: res.conversationId, text: 'again' }).ok).toBe(true)
  })

  it('reports provider errors by code', async () => {
    const model = new MockLanguageModelV4({
      doStream: () =>
        Promise.reject(
          new APICallError({
            message: 'slow down',
            url: 'u',
            requestBodyValues: {},
            statusCode: 429,
          }),
        ),
    })
    const { service, events } = setup(model)
    service.send({ text: 'hi' })
    await service.idle
    expect(events).toEqual([{ type: 'error', requestId: 'id2', code: 'RATE_LIMIT' }])
  })

  it('shows the model the latest turn speech analysis and keeps it out of stored history', async () => {
    const { model, calls } = replying('Say market once more. Ready?')
    const { service, store } = setup(model)
    const speech: SpeechSummary = {
      v: 2,
      score: 70,
      per: 0.2,
      findings: [
        {
          position: 4,
          word: 'market',
          ipa: 'mɑɹkɪt',
          target: 'ɹ',
          at: 'middle',
          heard: '',
          confirmed: false,
        },
      ],
      fixes: 1,
      pace: { wpm: 120, pauses: 1, longestPauseSec: 0.5 },
      intonation: { ending: 'falling', rangeSemitones: 5 },
    }
    service.send({ text: 'I go to the market', speech })
    await service.idle
    expect(sent(calls[0]!).at(-1)![1]).toContain('I go to the market\n\n[speech analysis v2')
    expect(store.messages('id1')[0]!.text).toBe('I go to the market')

    service.send({ conversationId: 'id1', text: 'typed message' })
    await service.idle
    const second = sent(calls[1]!)
    expect(second.find(([r]) => r === 'user')![1]).toBe(
      'I go to the market\n\n[earlier speech note: "market" had an unclear /ɹ/ (unconfirmed)]',
    )
    expect(second.at(-1)![1]).not.toContain('speech analysis')
  })

  it('replaces the last thing said, and its reply, with the correction', async () => {
    const { model, calls } = replying('Lovely. What next?')
    const { service, store } = setup(model)
    const first = service.send({ text: 'hello' })
    await service.idle
    const said = service.send({ conversationId: 'id1', text: 'I read tree books' })
    await service.idle
    if (!first.ok || !said.ok) throw new Error('not sent')

    expect(
      service.send({ conversationId: 'id1', text: 'x', replaceMessageId: first.messageId }),
    ).toEqual({ ok: false, code: 'NOT_FOUND' })
    expect(service.send({ text: 'x', replaceMessageId: said.messageId })).toEqual({
      ok: false,
      code: 'NOT_FOUND',
    })

    const finding = {
      position: 2,
      word: 'three',
      ipa: 'θɹi',
      target: 'θ',
      at: 'start' as const,
      heard: 't',
      confirmed: true,
    }
    const fixed = service.send({
      conversationId: 'id1',
      text: 'I read three books',
      replaceMessageId: said.messageId,
      speech: {
        v: 2,
        score: 80,
        per: 0.1,
        wer: 0.1,
        findings: [finding],
        fixes: 1,
        pace: { wpm: 120, pauses: 0, longestPauseSec: 0 },
        intonation: { ending: 'flat', rangeSemitones: 4 },
      },
    })
    await service.idle
    if (!fixed.ok) throw new Error('not sent')
    const messages = store.messages('id1')
    expect(messages.map((m) => m.text)).toEqual([
      'hello',
      'Lovely. What next?',
      'I read three books',
      'Lovely. What next?',
    ])
    expect(messages[2]).toMatchObject({ id: fixed.messageId, edited: true, findings: [finding] })
    expect(sent(calls.at(-1)!).some(([, text]) => text.includes('tree'))).toBe(false)

    service.setFindings({ conversationId: 'id1', messageId: fixed.messageId, findings: [] })
    expect(store.messages('id1')[2]).toMatchObject({ edited: true, findings: [] })
  })

  it('reminds the model of the last turn and stops pushing a word after two turns', async () => {
    const { model, calls } = replying('Try think again?')
    const { service } = setup(model)
    const finding = {
      position: 0,
      word: 'think',
      ipa: 'θɪŋk',
      target: 'θ',
      at: 'start' as const,
      heard: 't',
      confirmed: true,
    }
    const speech = (findings: (typeof finding)[]): SpeechSummary => ({
      v: 2,
      score: 70,
      per: 0.2,
      findings,
      fixes: 1,
      pace: { wpm: 120, pauses: 0, longestPauseSec: 0 },
      intonation: { ending: 'flat', rangeSemitones: 4 },
    })
    for (let turn = 0; turn < 3; turn++) {
      service.send({
        ...(turn ? { conversationId: 'id1' } : {}),
        text: `think ${turn}`,
        speech: speech([finding]),
      })
      await service.idle
    }
    const users = (call: number) => sent(calls[call]!).filter(([role]) => role === 'user')
    expect(users(1)[0]![1]).toBe(
      'think 0\n\n[earlier speech note: "think" had an unclear /θ/ (confirmed)]',
    )
    expect(users(1)[1]![1]).toContain('fix "think"')
    expect(users(2)[2]![1]).toContain('no sound stands out')

    service.send({ conversationId: 'id1', text: 'I think so', speech: speech([]) })
    await service.idle
    expect(users(3)[2]![1]).toContain('and the sound came through this time')
  })
})
