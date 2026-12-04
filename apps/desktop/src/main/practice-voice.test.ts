import { beforeEach, describe, expect, it, vi } from 'vitest'

type Fn = (event: unknown, ...args: unknown[]) => unknown
const registered = new Map<string, Fn>()
vi.mock('electron', () => ({
  app: { getPath: () => '/user' },
  ipcMain: { handle: (ch: string, fn: Fn) => registered.set(ch, fn) },
}))

import { IPC, type PracticeVoice } from '@engclaw/ipc-contract'
import type { ModelManager } from '@engclaw/models'
import { PRACTICE_VOICES } from '../shared/practice-voice'
import { registerInferenceHandlers } from './inference'
import { openStore } from './store'
import { registerTtsHandlers } from './tts'
import type { UtilityClient } from './utility-client'

const event = { senderFrame: { url: 'app://engclaw/' }, sender: { isDestroyed: () => true } }
const call = (channel: string, args: unknown) => registered.get(channel)!(event, args)
const audio = new Float32Array(16000)

function setup() {
  const calls: { method: string; params: Record<string, unknown> }[] = []
  const client = {
    call: (method: string, params: Record<string, unknown>) => {
      calls.push({ method, params })
      const value =
        method === 'speak'
          ? { samples: audio, sampleRate: 16000, cached: false }
          : { score: 80, language: 'en' }
      return { id: calls.length, result: Promise.resolve(value) }
    },
    cancel: () => undefined,
  } as unknown as UtilityClient
  const models = {
    list: async () =>
      ['phone', 'stt-en', 'tts-ref'].map((id) => ({ id, state: 'ready', path: `/models/${id}` })),
  } as unknown as ModelManager
  let chosen: PracticeVoice = 'female'
  const choice = { voice: () => chosen, bundledVoices: '/app/voices' }
  registerTtsHandlers(client, models, () => 'en', undefined, choice)
  registerInferenceHandlers(
    client,
    models,
    openStore(':memory:').videos,
    () => 'en',
    { vad: '/app/vad.onnx', pitch: '/app/pitch.onnx' },
    choice,
  )
  return { calls, choose: (v: PracticeVoice) => (chosen = v) }
}

const analyze = () => call(IPC.inferenceAnalyze, { requestId: 'r', audio, text: 'hi' })

describe('practice voice', () => {
  beforeEach(() => registered.clear())

  it('plays and scores with the same voice and speed, from the next request after a switch', async () => {
    const s = setup()
    for (const voice of ['female', 'male'] as const) {
      s.choose(voice)
      await call(IPC.ttsSpeak, { text: 'hi' })
      await analyze()
      const [spoke, scored] = s.calls.slice(-2).map((c) => c.params['kokoro'])
      expect(spoke).toEqual(scored)
      expect(spoke).toMatchObject({
        voice: PRACTICE_VOICES[voice].voice,
        speed: PRACTICE_VOICES[voice].speed,
      })
    }
  })

  it('keeps the female reference as it was: af_heart at normal speed, from the model folder', async () => {
    const s = setup()
    await call(IPC.ttsSpeak, { text: 'hi' })
    expect(s.calls[0]!.params['kokoro']).toEqual({
      modelDir: '/models/tts-ref',
      cacheDir: '/user/tts-cache',
      voice: 'af_heart',
      speed: 1,
    })
  })

  it('records the voice with the result', async () => {
    const s = setup()
    expect(await analyze()).toMatchObject({ value: { voice: 'af_heart' } })
    s.choose('male')
    const { voice, speed } = PRACTICE_VOICES.male
    expect(await analyze()).toMatchObject({ value: { voice: `${voice}@${speed}` } })
  })
})
