import { beforeEach, describe, expect, it, vi } from 'vitest'

type Fn = (event: unknown, ...args: unknown[]) => unknown
const registered = new Map<string, Fn>()
vi.mock('electron', () => ({
  ipcMain: { handle: (ch: string, fn: Fn) => registered.set(ch, fn) },
}))

import { IPC } from '@engclaw/ipc-contract'
import type { ModelManager } from '@engclaw/models'
import { registerInferenceHandlers } from './inference'
import { openStore } from './store'
import type { UtilityClient } from './utility-client'

const event = { senderFrame: { url: 'app://engclaw/' }, sender: { isDestroyed: () => true } }
const call = (channel: string, args: unknown) => registered.get(channel)!(event, args)
const audio = new Float32Array(16000)
const video = { videoId: 'aaaaaaaaaaa', start: 1, end: 4 }
const contour = { f0: [120], energy: [1], frameSec: 0.032 }

function setup() {
  const calls: { method: string; params: Record<string, unknown> }[] = []
  const client = {
    call: (method: string, params: Record<string, unknown>) => {
      calls.push({ method, params })
      const value =
        method === 'intonation'
          ? { result: { score: 1 }, referenceContour: contour }
          : { words: [], pauses: [] }
      return { id: calls.length, result: Promise.resolve(value) }
    },
    cancel: () => undefined,
  } as unknown as UtilityClient
  const models = {
    list: async () => [{ id: 'phone', state: 'ready', path: '/models/phone' }],
  } as unknown as ModelManager
  const store = openStore(':memory:')
  registerInferenceHandlers(client, models, store.videos, () => 'en', {
    vad: '/app/vad.onnx',
    pitch: '/app/pitch.onnx',
  })
  return { calls, store }
}

describe('main inference handlers', () => {
  beforeEach(() => registered.clear())

  it('tells the intonation request where the pitch model is', async () => {
    const { calls } = setup()
    await call(IPC.inferenceIntonation, { requestId: 'r', audio, reference: { audio } })
    expect(calls).toEqual([
      expect.objectContaining({
        method: 'intonation',
        params: expect.objectContaining({ modelPath: '/app/pitch.onnx' }),
      }),
    ])
  })

  it('gives word prosody both models shipped with the app', async () => {
    const { calls } = setup()
    await call(IPC.youtubeProsody, { ...video, text: 'hi', audio, language: 'en' })
    expect(calls[0]).toMatchObject({
      method: 'prosody',
      params: {
        models: { phone: '/models/phone', vad: '/app/vad.onnx', pitch: '/app/pitch.onnx' },
      },
    })
  })

  it('computes word prosody again when it was cached with the previous pitch tracker', async () => {
    const { calls, store } = setup()
    store.videos.putProsody(video.videoId, video.start, video.end, 'hi', 2, {
      words: [],
      pauses: [],
    })
    await call(IPC.youtubeProsody, { ...video, text: 'hi', audio, language: 'en' })
    expect(calls).toHaveLength(1)
    await call(IPC.youtubeProsody, { ...video, text: 'hi', audio, language: 'en' })
    expect(calls).toHaveLength(1)
  })
})
