import { describe, expect, it, vi } from 'vitest'
import type { ModelManager } from '@engclaw/models'
import type { UtilityClient } from '../utility-client'
import { localSpeech } from './speech'

describe('local speech: scoring', () => {
  it('names the sounds that came out as another one', async () => {
    const report = (expected: string, heard: string, confidence: number) => ({
      expected,
      heard,
      confidence,
    })
    const analysis = {
      score: 70,
      transcribe: 'sink',
      differences: {
        words_with_errors: ['think'],
        errors: [
          {
            position: 1,
            word: 'think',
            phones: [report('θ', 's', 0.9), report('ɪ', 'ɪ', 0.9), report('ŋ', 'n', 0.1)],
          },
        ],
      },
    }
    // Mandarin needs only the transcription model, which keeps the stand-ins small.
    const models = {
      list: async () => [{ id: 'asr-zh', state: 'ready', path: '/models/asr' }],
    } as unknown as ModelManager
    const client = {
      call: vi.fn(() => ({ result: Promise.resolve(analysis) })),
    } as unknown as UtilityClient
    const speech = localSpeech({
      client,
      models,
      learningLanguage: () => 'zh',
      bundled: { vad: '', pitch: '' },
      voice: { voice: () => 'heart', bundledVoices: '' },
    } as unknown as Parameters<typeof localSpeech>[0])

    expect(await speech.score(new Float32Array(16000), 'I think')).toMatchObject({
      score: 70,
      mistakes: [{ position: 1, word: 'think', expected: 'θ', heard: 's' }],
    })
  })
})
