import type { PronunciationResult } from '@engclaw/ipc-contract'
import { opcodes } from '@engclaw/pronounce/src/levenshtein'
import { splitWords } from '@engclaw/pronounce/src/compare'
import { spellNumbers } from '@engclaw/pronounce/src/numbers'

/** Pure view-model helpers for the result card (OpenPronounce result UI parity). */

type WordError = PronunciationResult['differences']['errors'][number]

/** A phone is shown as wrong (underlined) from this confidence up. */
export const WRONG_PHONE_CONFIDENCE = 0.5
/** A heard phone below this recognizer confidence is greyed out in "Your sounds". */
export const HEARD_PHONE_CONFIDENCE = 0.5

export interface WordChip {
  position: number
  word: string
  /** The word's expected sounds (IPA), from the phonemizer; also set for words said correctly. */
  expected: string[]
  error: WordError | null
}

/** One chip per reference word (same split as the phonemizer); flagged words carry their error. */
export function wordChips(result: PronunciationResult, text: string): WordChip[] {
  const { errors, expected_phones } = result.differences
  const words = splitWords(text)
  const count = Math.max(expected_phones.length, words.length)
  return Array.from({ length: count }, (_, position) => {
    const error = errors.find((e) => e.position === position) ?? null
    return {
      position,
      word: words[position] ?? error?.word ?? '',
      expected: expected_phones[position] ?? [],
      error,
    }
  })
}

export interface WordRecognition {
  matched: boolean
  heard?: string
}

/** Align recognized words by position so repeated words are each checked once. */
export function recognizeWords(expected: readonly string[], transcript: string): WordRecognition[] {
  // Numbers are compared as the words they are said as: `25` is "twenty five" on both sides.
  const words = (text: string) => splitWords(spellNumbers(text.replace(/’/gu, "'")))
  const heard = words(transcript)
  const parts = expected.flatMap((word, owner) => {
    const own = words(word)
    return (own.length ? own : [word.toLowerCase()]).map((part) => ({ part, owner }))
  })
  const matched: WordRecognition[] = parts.map(() => ({ matched: false }))
  for (const [tag, i1, i2, j1, j2] of opcodes(
    parts.map((p) => p.part),
    heard,
  )) {
    if (tag === 'equal' || (tag === 'replace' && i2 - i1 === j2 - j1)) {
      for (let i = i1; i < i2; i++)
        matched[i] = { matched: tag === 'equal', heard: heard[j1 + i - i1] }
    }
  }
  return expected.map((_, owner) => {
    const mine = matched.filter((_, i) => parts[i]!.owner === owner)
    const said = mine.flatMap((m) => (m.heard ? [m.heard] : []))
    return {
      matched: mine.every((m) => m.matched),
      ...(said.length ? { heard: said.join(' ') } : {}),
    }
  })
}

/** Position of the first flagged word, or null when every word is fine. */
export const firstFlagged = (chips: readonly WordChip[]): number | null =>
  chips.find((c) => c.error)?.position ?? null

export interface Verdict {
  flagged: number
  total: number
}

export const verdictOf = (chips: readonly WordChip[]): Verdict => ({
  flagged: chips.filter((c) => c.error).length,
  total: chips.length,
})

export const isWrongPhone = (confidence: number): boolean => confidence >= WRONG_PHONE_CONFIDENCE

export interface HeardSound {
  phone: string
  confident: boolean
}

export function heardSounds(result: PronunciationResult): HeardSound[] {
  const { heard_phones, heard_phones_confidence } = result.differences
  return heard_phones.map((phone, i) => ({
    phone,
    confident: (heard_phones_confidence[i] ?? 1) >= HEARD_PHONE_CONFIDENCE,
  }))
}

/** The ring's value after `elapsedMs` of an ease-out count-up to `score` over `durationMs`. */
export function countUp(score: number, elapsedMs: number, durationMs = 900): number {
  const target = Math.max(0, Math.min(100, score))
  const p = Math.max(0, Math.min(1, elapsedMs / durationMs))
  return target * (1 - Math.pow(1 - p, 3))
}

export type ScoreTone = 'good' | 'ok' | 'poor'
export const scoreTone = (score: number): ScoreTone =>
  score >= 80 ? 'good' : score >= 60 ? 'ok' : 'poor'

/** Sentence shown under "We heard": the recognizer's text, if any. */
export const heardText = (result: PronunciationResult): string => result.transcribe.trim()

export interface SubScores {
  /** Share of sounds said as expected. */
  accuracy: number
  /** Share of words the transcription recognised; not part of the score. */
  words: number
  /** Speaking pace against the reference voice; null where it is not measured (Mandarin). */
  pace: number | null
}

const percent = (x: number) => Math.round(Math.min(100, Math.max(0, x)))

/** The tiles beside the ring. */
export function subScores(result: PronunciationResult): SubScores {
  return {
    accuracy: percent(100 * (1 - result.differences.phoneme_error_rate)),
    words: percent(100 * (1 - result.differences.word_error_rate)),
    pace: result.pace === undefined ? null : percent(result.pace),
  }
}
