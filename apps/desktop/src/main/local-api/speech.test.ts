import { describe, expect, it, vi } from 'vitest'
import type { ModelManager } from '@engclaw/models'
import type { UtilityClient } from '../utility-client'
import { localSpeech } from './speech'

const report = (expected: string, heard: string, confidence: number, said = false) => ({
  expected,
  heard,
  confidence,
  said,
})

function speechHearing(differences: object) {
  const analysis = { score: 70, transcribe: 'sink', differences }
  // Mandarin needs only the transcription model, which keeps the stand-ins small.
  const models = {
    list: async () => [{ id: 'asr-zh', state: 'ready', path: '/models/asr' }],
  } as unknown as ModelManager
  const client = {
    call: vi.fn(() => ({ result: Promise.resolve(analysis) })),
  } as unknown as UtilityClient
  return localSpeech({
    client,
    models,
    learningLanguage: () => 'zh',
    bundled: { vad: '', pitch: '' },
    voice: { voice: () => 'heart', bundledVoices: '' },
  } as unknown as Parameters<typeof localSpeech>[0])
}

const score = (differences: object, sound?: string) =>
  speechHearing(differences).score(new Float32Array(16000), 'I think this', sound)

describe('local speech: scoring', () => {
  it('names the sounds that came out as another one', async () => {
    const differences = {
      words_with_errors: ['think'],
      errors: [
        {
          position: 1,
          word: 'think',
          phones: [report('θ', 's', 0.9), report('ɪ', 'ɪ', 0.9), report('ŋ', 'n', 0.1)],
        },
      ],
    }
    expect(await score(differences)).toMatchObject({
      score: 70,
      mistakes: [{ position: 1, word: 'think', expected: 'θ', heard: 's' }],
    })
  })

  // “think” is flagged; “this” was too close to flag.
  const differences = {
    words_with_errors: ['think'],
    errors: [{ position: 1, word: 'think', phones: [report('θ', 's', 0.9)] }],
    expected_words: ['I', 'think', 'this'],
    expected_phones: [['aɪ'], ['θ', 'ɪ', 'ŋ', 'k'], ['ð', 'ɪ', 's']],
    phone_reports: [
      [],
      [report('θ', 's', 0.9, true), report('k', 't', 0.9)],
      [report('ð', 'd', 0.9), report('s', 'z', 0.9)],
    ],
  }

  it('leaves out a sound the scorer accepts, as the sound check does', async () => {
    expect(await score(differences, 'θ')).toMatchObject({
      sound: { total: 1, hits: 1 },
      mistakes: [{ position: 1, word: 'think', expected: 'k', heard: 't' }],
    })
  })

  it('lists a word too close to flag only for the sound asked about', async () => {
    expect(await score(differences, 'ð')).toMatchObject({
      sound: { total: 1, hits: 0 },
      mistakes: [
        { position: 1, word: 'think', expected: 'k', heard: 't' },
        { position: 2, word: 'this', expected: 'ð', heard: 'd' },
      ],
    })
  })
})
