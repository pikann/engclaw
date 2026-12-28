import { describe, expect, it, vi } from 'vitest'
import type { LocalApiMicCommand, LocalApiMicReply } from '@engclaw/ipc-contract'
import { serveLocalApiMic } from './local-api-mic'
import type { Recorder } from './audio/recorder'

function setup(startError?: Error) {
  let send!: (command: LocalApiMicCommand) => void
  const replies: LocalApiMicReply[] = []
  const recorders: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = []
  serveLocalApiMic(
    {
      onMicCommand: (cb) => ((send = cb), () => undefined),
      micReady: vi.fn(async () => null),
      micReply: async (reply) => (replies.push(reply), null),
    },
    () => {
      const recorder = {
        start: vi.fn(async () => {
          if (startError) throw startError
        }),
        stop: vi.fn(async () => ({ samples: Float32Array.of(1), sampleRate: 16000, seconds: 1 })),
      }
      recorders.push(recorder)
      return recorder as unknown as Recorder
    },
  )
  return { send: (c: LocalApiMicCommand) => send(c), replies, recorders }
}

describe('local API microphone window', () => {
  it('records between start and stop', async () => {
    const t = setup()
    t.send({ id: 1, action: 'start' })
    await vi.waitFor(() => expect(t.replies).toHaveLength(1))
    t.send({ id: 2, action: 'stop' })
    await vi.waitFor(() => expect(t.replies).toHaveLength(2))
    expect(t.replies[1]).toEqual({ id: 2, ok: true, samples: Float32Array.of(1) })
    expect(t.recorders[0]!.stop).toHaveBeenCalledOnce()
  })

  it('releases the microphone on cancel without a reply', async () => {
    const t = setup()
    t.send({ id: 1, action: 'start' })
    await vi.waitFor(() => expect(t.replies).toHaveLength(1))
    t.send({ id: 2, action: 'cancel' })
    await vi.waitFor(() => expect(t.recorders[0]!.stop).toHaveBeenCalled())
    expect(t.replies).toHaveLength(1)
  })

  it.each([
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'not-found'],
    ['NotReadableError', 'busy'],
    ['AbortError', 'failed'],
  ])('reports %s as %s', async (name, error) => {
    const t = setup(Object.assign(new Error(name), { name }))
    t.send({ id: 7, action: 'start' })
    await vi.waitFor(() => expect(t.replies).toEqual([{ id: 7, ok: false, error }]))
  })

  it('releases a recorder cancelled before it has started', async () => {
    const t = setup()
    t.send({ id: 1, action: 'start' })
    t.send({ id: 2, action: 'cancel' })
    await vi.waitFor(() => expect(t.recorders[0]!.stop).toHaveBeenCalled())
    expect(t.recorders).toHaveLength(1)
  })
})
