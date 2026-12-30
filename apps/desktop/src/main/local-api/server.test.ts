import { request } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocalApiError, startLocalServer, type LocalApiBackend, type LocalServer } from './server'

const servers: LocalServer[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close()))
})

function backend(over: Partial<LocalApiBackend> = {}): LocalApiBackend {
  return {
    status: async () => ({ language: 'en' }),
    checkCanRecord: async () => undefined,
    startRecording: vi.fn(async () => undefined),
    stopRecording: vi.fn(async () => Float32Array.of(0, 0.5, -0.25)),
    cancelRecording: vi.fn(),
    transcribe: async () => 'a coffee please',
    score: async (_audio, text) => ({ score: 90, text }),
    phonemize: async (text) => ({ words: [{ word: text, phones: ['h', 'aɪ'] }] }),
    speak: async () => ({ samples: Float32Array.of(0.1, 0.2), sampleRate: 16000 }),
    chat: async () => ({ text: 'Hello!' }),
    ...over,
  }
}

async function start(over: Partial<LocalApiBackend> = {}, options = {}) {
  const b = backend(over)
  const server = await startLocalServer({ backend: b, ...options })
  servers.push(server)
  return { server, backend: b }
}

interface Reply {
  status: number
  body: Buffer
  json: Record<string, unknown>
}

/** node:http, so a test can set Host and Origin, which fetch does not allow. */
function call(
  server: LocalServer,
  method: string,
  path: string,
  { headers = {}, body }: { headers?: Record<string, string>; body?: string } = {},
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: server.port,
        method,
        path,
        headers: { Authorization: `Bearer ${server.token}`, ...headers },
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const bytes = Buffer.concat(chunks)
          const isJson = res.headers['content-type']?.startsWith('application/json')
          resolve({
            status: res.statusCode!,
            body: bytes,
            json: isJson ? JSON.parse(bytes.toString()) : {},
          })
        })
      },
    )
    req.on('error', reject)
    req.end(body)
  })
}

const text = (value: string) => ({ body: JSON.stringify({ text: value }) })

function connect(
  server: LocalServer,
  token = server.token,
): Promise<WebSocket & { seen: string[] }> {
  // Node's WebSocket takes headers, as Godot's does.
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/v1/events`, {
    headers: { Authorization: `Bearer ${token}` },
  } as unknown as string[]) as WebSocket & { seen: string[] }
  socket.seen = []
  socket.addEventListener('message', (e) => socket.seen.push(String(e.data)))
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve(socket))
    socket.addEventListener('error', () => reject(new Error('refused')))
  })
}

describe('local API: who may call', () => {
  it('listens on loopback with a new secret per launch', async () => {
    const a = await start()
    const b = await start()
    expect(a.server.address()).toBe('127.0.0.1')
    expect(a.server.token).not.toBe(b.server.token)
    expect(a.server.token.length).toBeGreaterThanOrEqual(40)
    expect((await call(a.server, 'GET', '/v1/status')).status).toBe(200)
  })

  it.each<[string, (s: LocalServer) => Record<string, string>]>([
    ['no secret', () => ({ Authorization: '' })],
    ['a wrong secret', (s) => ({ Authorization: `Bearer ${'x'.repeat(s.token.length)}` })],
    ['another host name', (s) => ({ Host: `evil.example:${s.port}` })],
    ['localhost', (s) => ({ Host: `localhost:${s.port}` })],
    ['a web page', () => ({ Origin: 'https://evil.example' })],
    ['an opaque origin', () => ({ Origin: 'null' })],
  ])('refuses %s', async (_name, headers) => {
    const { server, backend } = await start()
    const reply = await call(server, 'POST', '/v1/takes', { headers: headers(server) })
    expect(reply.status).toBe(403)
    expect(backend.startRecording).not.toHaveBeenCalled()
  })

  it('refuses an events connection without the secret', async () => {
    const { server } = await start()
    await expect(connect(server, 'wrong')).rejects.toThrow('refused')
  })

  it('limits the rate, and refused callers do not spend it', async () => {
    let time = 0
    const { server } = await start({}, { now: () => time })
    for (let i = 0; i < 50; i++)
      await call(server, 'GET', '/v1/status', { headers: { Authorization: '' } })
    const statuses: number[] = []
    for (let i = 0; i < 31; i++) statuses.push((await call(server, 'GET', '/v1/status')).status)
    expect(statuses.filter((s) => s === 200)).toHaveLength(30)
    expect(statuses.at(-1)).toBe(429)
    time += 1000
    expect((await call(server, 'GET', '/v1/status')).status).toBe(200)
  })

  it('does not repeat internal errors to the caller', async () => {
    const onError = vi.fn()
    const { server } = await start(
      {
        status: async () => {
          throw new Error('/Users/someone/secret sk-123')
        },
      },
      { onError },
    )
    const reply = await call(server, 'GET', '/v1/status')
    expect(reply.status).toBe(500)
    expect(reply.body.toString()).toBe('{"error":"FAILED"}')
    expect(onError).toHaveBeenCalled()
  })
})

describe('local API: recording and speech', () => {
  it('records, transcribes, scores and speaks, and reports each use', async () => {
    const onActivity = vi.fn()
    const { server } = await start({}, { onActivity })
    const events = await connect(server)
    const { json } = await call(server, 'POST', '/v1/takes')
    const id = json['id'] as string
    expect(onActivity).toHaveBeenLastCalledWith({ connected: true, mic: true, ai: false })

    const stopped = await call(server, 'DELETE', `/v1/takes/${id}`)
    expect(stopped.json).toMatchObject({ text: 'a coffee please', peak: 0.5 })
    expect(onActivity).toHaveBeenCalledWith({ connected: true, mic: false, ai: true })
    expect(onActivity).toHaveBeenLastCalledWith({ connected: true, mic: false, ai: false })

    const scored = await call(server, 'POST', `/v1/takes/${id}/score`, text('A coffee, please.'))
    expect(scored.json).toEqual({ score: 90, text: 'A coffee, please.' })

    const spoken = await call(server, 'POST', '/v1/speak', text('Here you are.'))
    expect(spoken.body.subarray(0, 4).toString()).toBe('RIFF')
    expect(spoken.body.length).toBe(44 + 4)

    await vi.waitFor(() => expect(events.seen).toHaveLength(2))
    expect(events.seen.map((e) => JSON.parse(e))).toEqual([
      { type: 'recording', on: true, id },
      { type: 'recording', on: false, id },
    ])
    events.close()
  })

  it("plays back the learner's own recording", async () => {
    const { server } = await start()
    const id = (await call(server, 'POST', '/v1/takes')).json['id'] as string
    await call(server, 'DELETE', `/v1/takes/${id}`)

    const audio = await call(server, 'GET', `/v1/takes/${id}/audio`)
    expect(audio.body.subarray(0, 4).toString()).toBe('RIFF')
    expect(audio.body.readUInt32LE(24)).toBe(16000)
    expect((await call(server, 'POST', `/v1/takes/${id}/audio`, text('hi'))).status).toBe(404)
    const unknown = '00000000-0000-4000-8000-000000000000'
    expect((await call(server, 'GET', `/v1/takes/${unknown}/audio`)).status).toBe(404)
  })

  it('passes the lesson sound on to scoring, and refuses a bad one', async () => {
    const score = vi.fn(async () => ({ score: 80 }))
    const { server } = await start({ score })
    const id = (await call(server, 'POST', '/v1/takes')).json['id'] as string
    await call(server, 'DELETE', `/v1/takes/${id}`)
    const path = `/v1/takes/${id}/score`

    await call(server, 'POST', path, { body: JSON.stringify({ text: 'think', sound: 'θ' }) })
    expect(score).toHaveBeenLastCalledWith(expect.anything(), 'think', 'θ')
    for (const sound of ['', 5, 'x'.repeat(9)]) {
      const reply = await call(server, 'POST', path, {
        body: JSON.stringify({ text: 'think', sound }),
      })
      expect(reply.status).toBe(400)
    }
    expect(score).toHaveBeenCalledTimes(1)
  })

  it('gives the sounds of a line', async () => {
    const { server } = await start()
    const reply = await call(server, 'POST', '/v1/phonemize', text('hi'))
    expect(reply.json).toEqual({ words: [{ word: 'hi', phones: ['h', 'aɪ'] }] })
    expect((await call(server, 'POST', '/v1/phonemize', text(''))).status).toBe(400)
  })

  it('records one take at a time', async () => {
    const { server } = await start()
    const replies = await Promise.all([1, 2].map(() => call(server, 'POST', '/v1/takes')))
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409])
  })

  it('reports why the microphone cannot be used, and can try again', async () => {
    let fail = true
    const { server } = await start({
      startRecording: async () => {
        if (fail) throw new LocalApiError(403, 'MIC_DENIED', 'no access')
      },
    })
    const reply = await call(server, 'POST', '/v1/takes')
    expect([reply.status, reply.json['error']]).toEqual([403, 'MIC_DENIED'])
    fail = false
    expect((await call(server, 'POST', '/v1/takes')).status).toBe(200)
  })

  it('does not open the microphone when a model is missing', async () => {
    const { server, backend } = await start({
      checkCanRecord: async () => {
        throw new LocalApiError(409, 'MODEL_MISSING', 'download it', 'stt-en')
      },
    })
    const reply = await call(server, 'POST', '/v1/takes')
    expect(reply.json).toMatchObject({ error: 'MODEL_MISSING', modelId: 'stt-en' })
    expect(backend.startRecording).not.toHaveBeenCalled()
  })

  it('closes the microphone after the longest take and keeps the audio', async () => {
    const { server, backend } = await start({}, { maxTakeMs: 20 })
    const id = (await call(server, 'POST', '/v1/takes')).json['id'] as string
    await vi.waitFor(() => expect(backend.stopRecording).toHaveBeenCalled())
    expect((await call(server, 'DELETE', `/v1/takes/${id}`)).status).toBe(200)
    expect(backend.stopRecording).toHaveBeenCalledTimes(1)
  })

  it('closes the microphone when the app goes away', async () => {
    const { server, backend } = await start()
    const events = await connect(server)
    await call(server, 'POST', '/v1/takes')
    events.close()
    await vi.waitFor(() => expect(backend.cancelRecording).toHaveBeenCalled())
  })

  it('keeps only the latest takes', async () => {
    const { server } = await start()
    const ids: string[] = []
    for (let i = 0; i < 5; i++) {
      const id = (await call(server, 'POST', '/v1/takes')).json['id'] as string
      await call(server, 'DELETE', `/v1/takes/${id}`)
      ids.push(id)
    }
    expect((await call(server, 'POST', `/v1/takes/${ids[0]}/score`, text('hi'))).status).toBe(404)
    expect((await call(server, 'POST', `/v1/takes/${ids[4]}/score`, text('hi'))).status).toBe(200)
  })

  it.each([
    ['not JSON', 'nope', 400],
    ['no text', '{}', 400],
    ['text that is not a string', '{"text":5}', 400],
    ['text too long', JSON.stringify({ text: 'a'.repeat(501) }), 400],
    ['a voice that is not a string', '{"text":"hi","voice":5}', 400],
    ['a speed that is not a number', '{"text":"hi","speed":"fast"}', 400],
    ['a speed out of range', '{"text":"hi","speed":3}', 400],
    ['a huge body', 'a'.repeat(20_000), 413],
  ])('rejects %s', async (_name, body, status) => {
    const { server } = await start()
    expect((await call(server, 'POST', '/v1/speak', { body })).status).toBe(status)
  })

  it('passes the voice and speed asked for to the speech model', async () => {
    const speak = vi.fn(async () => ({ samples: Float32Array.of(0.1), sampleRate: 16000 }))
    const { server } = await start({ speak })
    const body = JSON.stringify({ text: 'Hi.', voice: 'bf_emma', speed: 0.9 })
    expect((await call(server, 'POST', '/v1/speak', { body })).status).toBe(200)
    expect(speak).toHaveBeenCalledWith('Hi.', { voice: 'bf_emma', speed: 0.9 })
  })

  it('refuses more speech work than the queue should hold', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const { server } = await start({
      speak: async () => {
        await gate
        return { samples: new Float32Array(1), sampleRate: 16000 }
      },
    })
    const waiting = [1, 2, 3, 4].map(() => call(server, 'POST', '/v1/speak', text('hi')))
    await new Promise((r) => setTimeout(r, 100))
    expect((await call(server, 'POST', '/v1/speak', text('hi'))).status).toBe(429)
    release()
    expect((await Promise.all(waiting)).map((r) => r.status)).toEqual([200, 200, 200, 200])
  })

  it.each(['checkCanRecord', 'startRecording'] as const)(
    'leaves the microphone closed when the app goes away during %s',
    async (step) => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => (release = resolve))
      let open = false
      const onActivity = vi.fn()
      const { server } = await start(
        {
          [step]: () => gate,
          ...(step === 'checkCanRecord' && {
            startRecording: async () => void (open = true),
          }),
          cancelRecording: () => void (open = false),
        },
        { onActivity },
      )
      const events = await connect(server)
      const taking = call(server, 'POST', '/v1/takes')
      await new Promise((r) => setTimeout(r, 50))
      events.close()
      await vi.waitFor(() =>
        expect(onActivity).toHaveBeenLastCalledWith({ connected: false, mic: false, ai: false }),
      )
      // Still claimed: a second take must not race the one being abandoned.
      expect((await call(server, 'POST', '/v1/takes')).status).toBe(409)
      if (step === 'startRecording') open = true
      release()
      expect((await taking).json['error']).toBe('CANCELLED')
      expect(open).toBe(false)
    },
  )
})

describe('chat turns', () => {
  const post = (server: LocalServer, body: string) => call(server, 'POST', '/v1/chat', { body })

  it('hands the body to the backend and returns its answer', async () => {
    const chat = vi.fn(async () => ({ text: 'Hi there' }))
    const { server } = await start({ chat })
    const reply = await post(server, '{"messages":[]}')
    expect(reply.json).toEqual({ text: 'Hi there' })
    expect(chat).toHaveBeenCalledWith({ messages: [] })
  })

  it('refuses a body that is not JSON', async () => {
    const { server } = await start()
    expect((await post(server, 'hello')).json['error']).toBe('BAD_REQUEST')
  })

  it('answers BUSY when two turns are already waiting', async () => {
    let release = (): void => undefined
    const held = new Promise<object>((done) => (release = () => done({ text: 'ok' })))
    const chat = vi.fn(() => held)
    const { server } = await start({ chat })
    const first = post(server, '{}')
    const second = post(server, '{}')
    await vi.waitFor(() => expect(chat).toHaveBeenCalledTimes(2))
    expect((await post(server, '{}')).json['error']).toBe('BUSY')
    release()
    expect((await first).status).toBe(200)
    expect((await second).status).toBe(200)
  })
})
