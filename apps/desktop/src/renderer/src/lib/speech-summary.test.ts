import { describe, expect, it } from 'vitest'
import { SpeechSummary, type PronunciationResult } from '@engclaw/ipc-contract'
import {
  approxTokens,
  formatSpeechContext,
  SPEECH_CONTEXT_TOKEN_BUDGET,
} from '../../../main/agent/speech-context'
import { buildSpeechSummary } from './speech-summary'

const FRAME = 512 / 16000
const frames = (sec: number, v: number) => new Array<number>(Math.round(sec / FRAME)).fill(v)

/** A 4.5 s clip: 0.5 s lead silence, speech, a 0.6 s pause, speech, 0.5 s tail; rising pitch. */
function golden(errors: PronunciationResult['differences']['errors']): PronunciationResult {
  const energy = [
    ...frames(0.5, 2),
    ...frames(1.6, 120),
    ...frames(0.6, 3),
    ...frames(1.3, 120),
    ...frames(0.5, 2),
  ]
  const f0 = Array.from({ length: 200 }, (_, i) => 120 + i * 0.4)
  return {
    score: 72.5,
    distance: 10,
    differences: {
      word_distance: 2,
      phoneme_distance: 3,
      word_error_rate: 0.2,
      phoneme_error_rate: 0.15,
      errors,
      feedback: { code: 'NEEDS_WORK', words: errors.map((e) => e.word) },
      transcribe: 'yesterday i go to the market and buy some fruits',
      expected_vector: [],
      transcribed_vector: [],
      expected_phonemes: [],
      transcribed_phonemes: [],
      words_with_errors: errors.map((e) => e.word),
      expected_phones: [],
      heard_phones: [],
      heard_phones_confidence: [],
    },
    feedback: { code: 'NEEDS_WORK', words: errors.map((e) => e.word) },
    transcribe: 'yesterday i go to the market and buy some fruits',
    language: 'en',
    prosody: { f0, energy },
  }
}

const sound = (expected: string, heard: string, alignment: number) => ({
  expected,
  heard,
  confidence: 0.9,
  said: expected === heard,
  alignment,
})
/** `golden` with one finding per word given: the first sound of each is off by `alignment`. */
function withWords(words: [string, string[], string, number][], per = 0.15): PronunciationResult {
  const r = golden([])
  r.differences.phoneme_error_rate = per
  r.differences.expected_words = words.map((w) => w[0])
  r.differences.phone_reports = words.map(([, phones, heard, alignment]) =>
    phones.map((p, k) => (k ? sound(p, p, 0) : sound(p, heard, alignment))),
  )
  return r
}
const think: [string, string[], string, number] = ['think', ['θ', 'ɪ', 'ŋ', 'k'], 't', -9]
const level = { level: 'balanced' } as const

describe('buildSpeechSummary', () => {
  it('matches the schema, sends the findings as unconfirmed and measures pace and pauses', () => {
    const s = buildSpeechSummary(withWords([think]), level)
    expect(SpeechSummary.safeParse(s).success).toBe(true)
    expect(s.v).toBe(2)
    expect(s.fixes).toBe(1)
    expect(s.wer).toBeUndefined()
    expect(s.findings).toEqual([
      {
        position: 0,
        word: 'think',
        ipa: 'θɪŋk',
        target: 'θ',
        at: 'start',
        heard: 't',
        confirmed: false,
      },
    ])
    expect(s.pace.pauses).toBe(1)
    expect(s.pace.longestPauseSec).toBeCloseTo(0.6, 1)
    expect(s.pace.wpm).toBeGreaterThan(160)
    expect(s.pace.wpm).toBeLessThan(180)
    expect(s.intonation.ending).toBe('rising')
  })

  it('confirms the words of a corrected text, unless the text cannot be what was said', () => {
    const fits = buildSpeechSummary(withWords([think], 0.4), {
      ...level,
      corrected: { transcriptRate: 0.3 },
    })
    expect(fits.findings[0]).toMatchObject({ confirmed: true })
    expect(fits.wer).toBe(0.2)
    const unrelated = buildSpeechSummary(withWords([think], 0.9), {
      ...level,
      corrected: { transcriptRate: 0.1 },
    })
    expect(unrelated.findings).toEqual([])
  })

  it('names the word the transcript had where the learner meant another', () => {
    const s = buildSpeechSummary(withWords([think]), {
      ...level,
      corrected: { transcript: 'Sink.' },
    })
    expect(s.findings[0]).toMatchObject({ word: 'think', heardWord: 'sink' })
    expect(formatSpeechContext(s)).toContain('It sounded like "sink", with /t/.')
  })

  it('always helps with a corrected word, claiming less the less the analysis shows', () => {
    const corrected = { ...level, corrected: { transcript: 'sink' } }
    const weak = buildSpeechSummary(withWords([['think', ['θ', 'ɪ'], 't', -4.2]]), corrected)
    expect(weak.findings[0]).toMatchObject({ target: 'θ', certainty: 'possible' })
    expect(formatSpeechContext(weak)).toContain('the sound is a guess')

    const exact = withWords([think])
    exact.differences.phone_reports = [[]]
    exact.differences.expected_phones = [['θ', 'ɪ', 'ŋ', 'k']]
    const none = buildSpeechSummary(exact, corrected)
    expect(none.findings[0]).toMatchObject({ ipa: 'θɪŋk', target: '', certainty: 'none' })
    expect(formatSpeechContext(none)).toContain('no sound stood out')
    expect(formatSpeechContext(none)).not.toContain('Target sound')
  })

  it('has nothing to coach when feedback is off, and two fixes on detailed', () => {
    expect(buildSpeechSummary(withWords([think]), { level: 'off' }).findings).toEqual([])
    expect(buildSpeechSummary(withWords([think]), { level: 'detailed' }).fixes).toBe(2)
  })

  it('handles a clip with nothing to fix and silence only', () => {
    const r = golden([])
    r.prosody = { f0: [], energy: frames(1, 0) }
    const s = buildSpeechSummary(r, level)
    expect(s.findings).toEqual([])
    expect(s.pace.pauses).toBe(0)
    expect(s.intonation).toEqual({ ending: 'flat', rangeSemitones: 0 })
    expect(formatSpeechContext(s)).toContain('no sound stands out')
  })
})

describe('formatSpeechContext', () => {
  it('teaches the correct sound first: IPA, place, tip, examples, then what was heard', () => {
    const text = formatSpeechContext(buildSpeechSummary(withWords([think]), level))
    expect(text).toMatch(
      /fix "think": say \/θɪŋk\/\. Target sound \/θ\/ at the start: Put your tongue tip.+ Like "\w+", "\w+"\. It sounded like \/t\/\. \(unconfirmed: possibly misheard/,
    )
    expect(text).toContain('work on at most 1 of these')
    expect(text).not.toContain('word errors')
  })

  it('says a missing sound is missing and stays within the budget with long words', () => {
    const long = (n: number): [string, string[], string, number] => [
      'extraordinarily'.repeat(2) + n,
      ['θ', ...new Array<string>(60).fill('k')],
      '',
      -12,
    ]
    const text = formatSpeechContext(
      buildSpeechSummary(withWords([long(1), long(2), long(3)]), { level: 'detailed' }),
    )
    expect(approxTokens(text)).toBeLessThanOrEqual(SPEECH_CONTEXT_TOKEN_BUDGET)
    expect(text).toContain('It seemed to be missing.')
    expect(text).toContain('[speech analysis v2')
  })
})
