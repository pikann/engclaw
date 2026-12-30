// The Local API (ENGC-344): the loopback server other apps on this computer use for recording,
// speech and chat with the AI provider. Anything on this
// computer can try a local port, so every request needs the per-launch secret, the exact Host and no
// Origin (which a web page always sends). No Electron imports: tests run it in plain Node.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'
import type { SpeakAs } from '../../shared/character-voices'
import { encodePcmWav } from '../../shared/pcm-wav'

export const MAX_TAKE_SECONDS = 60
const TAKE_SAMPLE_RATE = 16_000
export const MAX_TEXT_LENGTH = 500
export const MIN_SPEED = 0.5
export const MAX_SPEED = 1.5
const MAX_VOICE_LENGTH = 40
const MAX_PHONE_LENGTH = 8
const MAX_BODY_BYTES = 16 * 1024
const KEPT_TAKES = 4
const MAX_SOCKETS = 4
/** Requests allowed at once, then this many more each minute. */
const BURST = 30
const PER_MINUTE = 120
/** Speech requests waiting or running; the inference queue serves one at a time. */
const MAX_PENDING = 4
/** Chat turns waiting on the AI provider. They do not queue behind speech. */
const MAX_CHATS = 2
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

/** A failure the caller is told about, by a stable code. */
export class LocalApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly modelId?: string,
  ) {
    super(message)
  }
}

export interface LocalApiBackend {
  /** Language, installed models and microphone access. */
  status(): Promise<object>
  /** Throws if a recording could not be used, before the microphone opens. */
  checkCanRecord(): Promise<void>
  /** Resolves once audio is arriving. */
  startRecording(): Promise<void>
  /** 16 kHz mono PCM of what was recorded. */
  stopRecording(): Promise<Float32Array>
  cancelRecording(): void
  transcribe(audio: Float32Array): Promise<string>
  /** With `sound`, a phone, the reply also says whether that sound was heard: see `checkSound`. */
  score(audio: Float32Array, text: string, sound?: string): Promise<object>
  /** The sounds of each word, for drawing the mouth. */
  phonemize(text: string): Promise<object>
  speak(text: string, as: SpeakAs): Promise<{ samples: Float32Array; sampleRate: number }>
  /** Checks the request itself, and reports every failure as a `LocalApiError`. */
  chat(request: unknown): Promise<object>
}

export interface LocalApiActivity {
  /** An app holds an events connection. */
  connected: boolean
  mic: boolean
  ai: boolean
}

export interface LocalServer {
  port: number
  /** Handed to the app at launch; never written to logs. */
  token: string
  address(): string
  close(): Promise<void>
}

export interface LocalServerOptions {
  backend: LocalApiBackend
  onActivity?: (activity: LocalApiActivity) => void
  onError?: (error: unknown) => void
  now?: () => number
  maxTakeMs?: number
}

/** One WebSocket frame from the server: final, unmasked. */
function frame(opcode: number, payload: Buffer): Buffer {
  const n = payload.length
  const head =
    n < 126 ? Buffer.from([0x80 | opcode, n]) : Buffer.from([0x80 | opcode, 126, n >> 8, n & 255])
  return Buffer.concat([head, payload])
}

type Take = {
  id: string
  /** Audio is arriving. */
  live?: boolean
  cancelled?: boolean
  timer?: NodeJS.Timeout
  stopping?: Promise<void>
}

export function startLocalServer({
  backend,
  onActivity,
  onError,
  now = Date.now,
  maxTakeMs = MAX_TAKE_SECONDS * 1000,
}: LocalServerOptions): Promise<LocalServer> {
  const token = randomBytes(32).toString('base64url')
  const expected = Buffer.from(`Bearer ${token}`)
  const sockets = new Set<Duplex>()
  /** Finished recordings, newest last. */
  const takes = new Map<string, Float32Array>()
  let recording: Take | null = null
  let pending = 0
  let chats = 0
  let budget = BURST
  let filledAt = now()
  let port = 0

  const activity = (): LocalApiActivity => ({
    connected: sockets.size > 0,
    mic: recording !== null && !recording.cancelled && !recording.stopping,
    ai: pending > 0 || chats > 0,
  })
  const changed = (): void => onActivity?.(activity())
  const emit = (event: object): void => {
    const data = frame(1, Buffer.from(JSON.stringify(event)))
    for (const socket of sockets) socket.write(data)
  }

  const allowed = (req: IncomingMessage): boolean => {
    const given = Buffer.from(req.headers.authorization ?? '')
    return (
      req.headers.host === `127.0.0.1:${port}` &&
      req.headers.origin === undefined &&
      given.length === expected.length &&
      timingSafeEqual(given, expected)
    )
  }

  /** Only requests with the secret spend it, so others cannot starve the real caller. */
  function takeBudget(): boolean {
    const t = now()
    budget = Math.min(BURST, budget + ((t - filledAt) / 60_000) * PER_MINUTE)
    filledAt = t
    if (budget < 1) return false
    budget -= 1
    return true
  }

  async function speech<T>(fn: () => Promise<T>): Promise<T> {
    if (pending >= MAX_PENDING) throw new LocalApiError(429, 'BUSY', 'too many requests waiting')
    pending++
    changed()
    try {
      return await fn()
    } finally {
      pending--
      changed()
    }
  }

  async function chatTurn(request: unknown): Promise<object> {
    if (chats >= MAX_CHATS) throw new LocalApiError(429, 'BUSY', 'too many requests waiting')
    chats++
    changed()
    try {
      return await backend.chat(request)
    } finally {
      chats--
      changed()
    }
  }

  async function startTake(): Promise<{ id: string }> {
    if (recording) throw new LocalApiError(409, 'ALREADY_RECORDING', 'a recording is running')
    // Claimed before the first await, so two requests cannot both open the microphone.
    const take: Take = { id: randomUUID() }
    recording = take
    const stillWanted = (): void => {
      if (take.cancelled) throw new LocalApiError(409, 'CANCELLED', 'the recording was cancelled')
    }
    try {
      await backend.checkCanRecord()
      stillWanted()
      changed()
      await backend.startRecording()
      // Cancelled while the microphone was opening: it is open now, so close it.
      if (take.cancelled) backend.cancelRecording()
      stillWanted()
    } catch (e) {
      recording = null
      changed()
      throw e
    }
    take.live = true
    take.timer = setTimeout(() => void finish(take).catch((e) => onError?.(e)), maxTakeMs)
    emit({ type: 'recording', on: true, id: take.id })
    return { id: take.id }
  }

  /** Closes the microphone and keeps the audio. */
  function finish(take: Take): Promise<void> {
    take.stopping ??= (async () => {
      clearTimeout(take.timer)
      try {
        takes.set(take.id, await backend.stopRecording())
        while (takes.size > KEPT_TAKES) takes.delete(takes.keys().next().value!)
      } finally {
        if (recording === take) recording = null
        emit({ type: 'recording', on: false, id: take.id })
        changed()
      }
    })()
    changed()
    return take.stopping
  }

  /** A take still opening keeps its place until it has closed the microphone again. */
  function cancelRecording(): void {
    if (!recording || recording.stopping) return
    if (recording.live) {
      clearTimeout(recording.timer)
      recording = null
      backend.cancelRecording()
    } else recording.cancelled = true
    changed()
  }

  const audioOf = (id: string): Float32Array => {
    const audio = takes.get(id)
    if (!audio) throw new LocalApiError(404, 'NO_TAKE', 'no such recording')
    return audio
  }

  async function readJson(req: IncomingMessage): Promise<unknown> {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > MAX_BODY_BYTES) throw new LocalApiError(413, 'TOO_LARGE', 'the body is too large')
      chunks.push(chunk)
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      throw new LocalApiError(400, 'BAD_REQUEST', 'the body must be JSON')
    }
  }

  function textOf(body: unknown): string {
    const text = (body as { text?: unknown } | null)?.text
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT_LENGTH)
      throw new LocalApiError(
        400,
        'BAD_REQUEST',
        `text must have 1 to ${MAX_TEXT_LENGTH} characters`,
      )
    return text
  }

  /** Optional: the sound a lesson line practises. */
  function soundOf(body: unknown): string | undefined {
    const { sound } = body as { sound?: unknown }
    if (sound === undefined) return undefined
    if (typeof sound !== 'string' || !sound || sound.length > MAX_PHONE_LENGTH)
      throw new LocalApiError(400, 'BAD_REQUEST', 'sound must be a phone')
    return sound
  }

  /** The voice and speed are optional: without them the learner's practice voice speaks. */
  function speakAs(body: unknown): SpeakAs {
    const { voice, speed } = body as { voice?: unknown; speed?: unknown }
    if (voice !== undefined && (typeof voice !== 'string' || voice.length > MAX_VOICE_LENGTH))
      throw new LocalApiError(400, 'BAD_REQUEST', 'voice must be a short string')
    if (
      speed !== undefined &&
      (typeof speed !== 'number' || !(speed >= MIN_SPEED && speed <= MAX_SPEED))
    )
      throw new LocalApiError(400, 'BAD_REQUEST', `speed must be from ${MIN_SPEED} to ${MAX_SPEED}`)
    return { voice, speed }
  }

  async function route(req: IncomingMessage): Promise<object | Buffer> {
    const { method, url = '' } = req
    if (method === 'GET' && url === '/v1/status') return backend.status()
    if (method === 'POST' && url === '/v1/takes') return startTake()
    const take = /^\/v1\/takes\/([0-9a-f-]{36})(\/score|\/audio)?$/.exec(url)
    if (take && method === 'DELETE' && !take[2]) {
      const id = take[1]!
      if (recording?.id === id) await finish(recording)
      const audio = audioOf(id)
      const text = await speech(() => backend.transcribe(audio))
      const peak = audio.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
      return { id, text, seconds: audio.length / TAKE_SAMPLE_RATE, peak }
    }
    // The learner's own recording, to hear beside the model voice.
    if (take && method === 'GET' && take[2] === '/audio')
      return Buffer.from(encodePcmWav(audioOf(take[1]!), TAKE_SAMPLE_RATE))
    if (take && method === 'POST' && take[2] === '/score') {
      const audio = audioOf(take[1]!)
      const body = await readJson(req)
      const text = textOf(body)
      const sound = soundOf(body)
      return speech(() => backend.score(audio, text, sound))
    }
    if (method === 'POST' && url === '/v1/phonemize') {
      const text = textOf(await readJson(req))
      return speech(() => backend.phonemize(text))
    }
    if (method === 'POST' && url === '/v1/speak') {
      const body = await readJson(req)
      const text = textOf(body)
      const as = speakAs(body)
      const { samples, sampleRate } = await speech(() => backend.speak(text, as))
      return Buffer.from(encodePcmWav(samples, sampleRate))
    }
    if (method === 'POST' && url === '/v1/chat') return chatTurn(await readJson(req))
    throw new LocalApiError(404, 'NOT_FOUND', 'no such route')
  }

  function send(res: ServerResponse, status: number, body: object | Buffer): void {
    const audio = Buffer.isBuffer(body)
    res.writeHead(status, {
      'Content-Type': audio ? 'audio/wav' : 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(audio ? body : JSON.stringify(body))
  }

  const server = createServer((req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'FORBIDDEN' })
    if (!takeBudget()) return send(res, 429, { error: 'RATE_LIMITED' })
    route(req).then(
      (body) => send(res, 200, body),
      (e: unknown) => {
        if (e instanceof LocalApiError)
          return send(res, e.status, {
            error: e.code,
            message: e.message,
            ...(e.modelId ? { modelId: e.modelId } : {}),
          })
        // Internal errors can name files and providers, so the caller only learns that it failed.
        onError?.(e)
        send(res, 500, { error: 'FAILED' })
      },
    )
  })

  server.on('upgrade', (req: IncomingMessage, socket: Duplex) => {
    const key = req.headers['sec-websocket-key']
    if (req.url !== '/v1/events' || !key || !allowed(req) || sockets.size >= MAX_SOCKETS)
      return void socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    const accept = createHash('sha1')
      .update(key + WS_GUID)
      .digest('base64')
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    )
    sockets.add(socket)
    const drop = (): void => {
      if (!sockets.delete(socket)) return
      socket.destroy()
      // The app is gone: nothing may keep listening.
      if (!sockets.size) cancelRecording()
      changed()
    }
    // The app sends nothing but control frames; a close frame ends the connection.
    socket.on('data', (data: Buffer) => {
      if ((data[0]! & 0x0f) === 8) drop()
    })
    socket.on('error', drop)
    socket.on('close', drop)
    socket.on('end', drop)
    changed()
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      port = (server.address() as AddressInfo).port
      resolve({
        port,
        token,
        address: () => (server.address() as AddressInfo).address,
        close: () =>
          new Promise((done) => {
            cancelRecording()
            for (const socket of sockets) socket.destroy()
            sockets.clear()
            takes.clear()
            changed()
            server.close(() => done())
            server.closeAllConnections()
          }),
      })
    })
  })
}
