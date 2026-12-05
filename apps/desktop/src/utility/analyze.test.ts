import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PronunciationResult } from '@engclaw/ipc-contract'
import { CachedPhonemizer, type PhonemizeBackend, type WordReport } from '@engclaw/pronounce'
import { CHART_PITCH_RANGE, type PitchRange } from '@engclaw/prosody'
import { analyzeRecording, soundReports, type Control } from './analyze'
import { InferenceError } from './errors'
import type { ModelAdapter, ModelOutput } from './model-adapter'

const ctl: Control = { stage: () => undefined, check: () => undefined }

// A tiny espeak: letter-per-phone, so word phones are predictable without the binary.
const backend: PhonemizeBackend = {
  phonemize: async (lines) =>
    lines.map((l) =>
      l
        .split(' ')
        .map((w) => [...w].join('_'))
        .join(' '),
    ),
}

const tokens = ['<pad>', 'h', 'i']
/** A CTC "recording" that says the given token ids, 3 frames each, with high posteriors. */
function speaking(ids: number[]): ModelOutput {
  const frames = ids.length * 3
  const logits = new Float32Array(frames * tokens.length).fill(-8)
  ids.forEach((id, i) => {
    for (let f = 0; f < 3; f++) logits[(i * 3 + f) * tokens.length + id] = 8
  })
  return { logits, frames, vocabSize: tokens.length }
}
const adapter = (run: (s: Float32Array) => ModelOutput): ModelAdapter => ({
  vocab: { tokens, blankId: 0 },
  sampleRate: 16000,
  frameSeconds: 0.02,
  run: async (s) => run(s),
  dispose: async () => undefined,
})

const audio = new Float32Array(16000).map((_, i) => Math.sin(i / 20))

/** A pitch tracker that hears nothing for half a second, then 200 Hz, and notes what it was asked. */
const asked: PitchRange[] = []
const pitch = {
  track: async (a: Float32Array, range: PitchRange) => {
    asked.push(range)
    const f0 = Float32Array.from({ length: Math.floor(a.length / 256) }, (_, i) =>
      i < 31 ? 0 : 200,
    )
    return { f0, frameSec: 0.016 }
  },
}

/** A recording and a different reference voice, told apart by identity. */
const voice = new Float32Array(16000)
const deps = (said: number[], heard: string) => ({
  phone: adapter((s) => speaking(s === voice ? [1, 2] : said)),
  transcribe: async () => heard,
  phonemizer: new CachedPhonemizer(backend),
  reference: async () => voice,
  pitch,
})

describe('analyzeRecording', () => {
  it('scores a correct reading high and reports it in the OpenPronounce shape', async () => {
    const result = await analyzeRecording(deps([1, 2], 'Hi.'), audio, 'hi', 'en', ctl)
    expect(() => PronunciationResult.parse(result)).not.toThrow()
    expect(result.differences.expected_phones).toEqual([['h', 'i']])
    expect(result.differences.heard_phones).toEqual(['h', 'i'])
    expect(result.differences.phoneme_error_rate).toBe(0)
    expect(result.differences.word_error_rate).toBe(0)
    expect(result.differences.words_with_errors).toEqual([])
    expect(result.transcribe).toBe('Hi.')
    expect(result.score).toBeGreaterThan(90)
    expect(result.pace).toBe(100)
    expect(result).not.toHaveProperty('acoustic_distance')
    expect(result.prosody.f0.length).toBeGreaterThan(0)
    expect(result.prosody.f0.length).toBe(result.prosody.energy.length)
  })

  it('charts the tracked pitch on the energy frames, filling unvoiced gaps', async () => {
    asked.length = 0
    const result = await analyzeRecording(deps([1, 2], 'Hi.'), audio, 'hi', 'en', ctl)
    expect(asked).toEqual([CHART_PITCH_RANGE])
    expect(result.prosody.f0).toEqual(new Array(result.prosody.energy.length).fill(200))
  })

  it('flags a mispronounced word and scores it lower', async () => {
    const right = await analyzeRecording(deps([1, 2], 'Hi.'), audio, 'hi', 'en', ctl)
    const wrong = await analyzeRecording(deps([2, 1], 'Ha.'), audio, 'hi', 'en', ctl)
    expect(wrong.differences.words_with_errors).toEqual(['hi'])
    expect(wrong.feedback).toEqual({ code: 'NEEDS_WORK', words: ['hi'] })
    expect(wrong.differences.errors[0]).toMatchObject({ word: 'hi', expected: 'hi' })
    expect(wrong.score).toBeLessThan(right.score - 20)
  })

  it('gives the same score whatever the transcription model heard', async () => {
    const heard = await analyzeRecording(deps([1, 2], 'Hi.'), audio, 'hi', 'en', ctl)
    const misheard = await analyzeRecording(deps([1, 2], 'Something else.'), audio, 'hi', 'en', ctl)
    expect(misheard.score).toBe(heard.score)
    expect(misheard.differences.word_error_rate).toBeGreaterThan(0)
  })

  it('scores each expected sound only when asked to', async () => {
    const plain = await analyzeRecording(deps([1, 2], 'Hi.'), audio, 'hi', 'en', ctl)
    expect(plain.differences.phone_reports).toEqual([[]])
    const wrong = deps([2, 1], 'Ha.')
    const unscored = await analyzeRecording(wrong, audio, 'hi', 'en', ctl)
    expect(unscored.differences.phone_reports![0]![0]).not.toHaveProperty('alignment')
    const scored = await analyzeRecording(wrong, audio, 'hi', 'en', ctl, { soundScores: true })
    expect(scored.differences.phone_reports![0]![0]!.alignment).toEqual(expect.any(Number))
    expect(scored.score).toBe(unscored.score)
  })

  it('stops between stages once cancelled', async () => {
    const stages: string[] = []
    const cancelling: Control = {
      stage: (s) => stages.push(s),
      check: () => {
        if (stages.includes('synthesizing')) throw new InferenceError('CANCELLED', 'cancelled')
      },
    }
    const never = () => {
      throw new Error('model must not run after cancel')
    }
    await expect(
      analyzeRecording(
        { ...deps([], ''), phone: adapter(never), transcribe: async () => never() },
        audio,
        'hi',
        'en',
        cancelling,
      ),
    ).rejects.toMatchObject({ code: 'CANCELLED' })
  })

  it('rejects text with no speakable words', async () => {
    await expect(analyzeRecording(deps([], ''), audio, '!!!', 'en', ctl)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    })
  })
})

describe('golden vectors', () => {
  it('DTW-aligned codepoint vectors reproduce the Python reference', async () => {
    const { fastDtw, alignByPath } = await import('@engclaw/pronounce')
    for (const name of ['bundled-developer-error-an', 'bundled-developer-error-an-good']) {
      const g = JSON.parse(
        readFileSync(
          new URL(`../../../../tests/golden/cases/${name}.json`, import.meta.url),
          'utf8',
        ),
      ) as { result: { differences: Record<string, unknown> } }
      const d = g.result.differences as {
        expected_phonemes: string[]
        transcribed_phonemes: string[]
        expected_vector: number[]
        transcribed_vector: number[]
        phoneme_distance: number
      }
      const cp = (p: string[]) => Float32Array.from([...p.join(' ')].map((c) => c.codePointAt(0)!))
      const r = fastDtw(cp(d.expected_phonemes), cp(d.transcribed_phonemes), 1)
      const aligned = alignByPath(cp(d.expected_phonemes), cp(d.transcribed_phonemes), r.path)
      expect(r.distance).toBe(d.phoneme_distance)
      expect(aligned.a).toHaveLength(d.expected_vector.length)
      expect(aligned.b).toHaveLength(d.transcribed_vector.length)
      // Equal-cost paths can tie-break differently from Python's fastdtw; the distance and the
      // transcript side are exact, and one case is exact on both sides.
      expect(aligned.b).toEqual(d.transcribed_vector)
      if (name.endsWith('-good')) expect(aligned.a).toEqual(d.expected_vector)
    }
  })
})

describe('soundReports', () => {
  const word = (heard: [string, string][], actual: string[]): WordReport => ({
    position: 0,
    word: 'sit',
    expected: heard.map(([expected]) => expected),
    actual,
    distance: 1,
    weightedEdits: 1,
    phones: heard.map(([expected, h]) => ({ expected, heard: h, confidence: 0.5 })),
  })
  const said = (r: ReturnType<typeof soundReports>) => r.map((p) => p.said)
  const learner = word(
    [
      ['s', 's'],
      ['ɪ', 'ɛ'],
      ['t', 't'],
    ],
    ['s', 'ɛ', 't'],
  )

  it('accepts what the recognizer also hears in the reference voice', () => {
    expect(said(soundReports(learner, undefined))).toEqual([true, false, true])
    expect(said(soundReports(learner, learner))).toEqual([true, true, true])
  })

  it('never accepts a dropped sound that way', () => {
    const dropped = word([['t', '']], [])
    expect(said(soundReports(dropped, dropped))).toEqual([false])
  })

  it('has nothing to report for a word said exactly', () => {
    expect(soundReports({ ...learner, phones: [] }, learner)).toEqual([])
  })
})
