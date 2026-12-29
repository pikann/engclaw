import { describe, expect, it, vi } from 'vitest'
import type { ProviderConfig } from '../llm/provider'
import { chat, type ChatDeps } from './chat'

const config: ProviderConfig = {
  baseUrl: 'http://127.0.0.1:9/v1',
  model: 'fake',
  apiKey: '',
  headers: [],
}

/** An OpenAI-style completion, as a provider would send it. */
function completion(message: object): Response {
  return Response.json({
    id: '1',
    created: 0,
    model: 'fake',
    choices: [{ index: 0, message: { role: 'assistant', ...message }, finish_reason: 'stop' }],
  })
}

interface Sent {
  messages: { role: string; content?: unknown }[]
  tools?: { function: { name: string } }[]
}

function fake(answer: () => Response | Promise<Response>, over: Partial<ChatDeps> = {}) {
  const sent: Sent[] = []
  const deps: ChatDeps = {
    llm: () => config,
    fetch: async (_url, init) => {
      sent.push(JSON.parse(String(init.body)) as Sent)
      return answer()
    },
    ...over,
  }
  return { deps, sent }
}

const lookUp = {
  name: 'look_up',
  description: 'Looks something up.',
  parameters: { type: 'object', properties: {} },
}
const body = {
  system: 'Answer briefly.',
  messages: [{ role: 'user', content: 'something private' }],
  tools: [lookUp],
}

const code = async (turn: Promise<unknown>): Promise<string> =>
  turn.then(
    () => 'no error',
    (e: { code: string }) => e.code,
  )

describe('a chat turn', () => {
  it("sends the caller's prompt, history and tools, and nothing of its own", async () => {
    const { deps, sent } = fake(() => completion({ content: ' **Sure!** ' }))
    expect(await chat(body, deps)).toEqual({ text: '**Sure!**' })
    expect(sent[0]!.messages).toEqual([
      { role: 'system', content: 'Answer briefly.' },
      { role: 'user', content: 'something private' },
    ])
    expect(sent[0]!.tools?.map((t) => t.function.name)).toEqual(['look_up'])
  })

  it('adds no system message when the caller sends none', async () => {
    const { deps, sent } = fake(() => completion({ content: 'Hi' }))
    await chat({ messages: body.messages }, deps)
    expect(sent[0]!.messages.map((m) => m.role)).toEqual(['user'])
  })

  it('returns a tool call, then takes its result', async () => {
    const call = { id: 'c1', type: 'function', function: { name: 'look_up', arguments: '{}' } }
    let answer: object = { content: '', tool_calls: [call] }
    const { deps, sent } = fake(() => completion(answer))
    const toolCall = { id: 'c1', name: 'look_up', arguments: {} }
    expect(await chat(body, deps)).toEqual({ toolCall })
    answer = { content: 'Found it.' }
    const messages = [
      ...body.messages,
      { role: 'assistant', toolCall },
      { role: 'tool', toolCallId: 'c1', result: { found: true } },
    ]
    expect(await chat({ ...body, messages }, deps)).toEqual({ text: 'Found it.' })
    expect(sent[1]!.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool'])
  })

  it('refuses a request in the wrong shape', async () => {
    const { deps, sent } = fake(() => completion({ content: 'Hi' }))
    expect(await code(chat({ messages: [] }, deps))).toBe('BAD_REQUEST')
    expect(await code(chat(null, deps))).toBe('BAD_REQUEST')
    const orphan = { messages: [{ role: 'tool', toolCallId: 'gone', result: 1 }] }
    expect(await code(chat(orphan, deps))).toBe('BAD_REQUEST')
    expect(sent).toHaveLength(0)
  })

  it('reports why it failed, without what was said', async () => {
    const refused = (status: number, gateway: string) => () =>
      Response.json({ error: { code: gateway, message: 'no' } }, { status })
    expect(await code(chat(body, fake(refused(429, 'QUOTA_EXCEEDED')).deps))).toBe('QUOTA_EXCEEDED')
    expect(await code(chat(body, fake(refused(429, 'RATE_LIMITED')).deps))).toBe('RATE_LIMITED')
    expect(await code(chat(body, fake(refused(401, 'x')).deps))).toBe('UNAUTHORIZED')
    expect(await code(chat(body, fake(refused(500, 'x')).deps))).toBe('FAILED')
    const none = fake(() => completion({}), { llm: () => null })
    expect(await code(chat(body, none.deps))).toBe('NO_PROVIDER')
    const signedOut = fake(() => completion({}), {
      llm: () => ({ ...config, auth: async () => null }),
    })
    expect(await code(chat(body, signedOut.deps))).toBe('UNAUTHORIZED')
    const error: unknown = await chat(body, fake(refused(500, 'x')).deps).catch((e) => e)
    expect(JSON.stringify(error)).not.toContain('private')
    expect((error as Error).cause).toBeUndefined()
  })

  it('gives up on a provider that does not answer', async () => {
    const log = vi.spyOn(console, 'error')
    const { deps } = fake(() => completion({}), {
      timeoutMs: 20,
      fetch: (_url, init) =>
        new Promise((_done, fail) =>
          init.signal!.addEventListener('abort', () => fail(init.signal!.reason as Error)),
        ),
    })
    expect(await code(chat(body, deps))).toBe('TIMEOUT')
    expect(log).not.toHaveBeenCalled()
  })
})
