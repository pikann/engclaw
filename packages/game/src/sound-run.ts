/**
 * Rules of one IPA learning chapter: listen (ear training), say each word, then the boss sentence.
 * Pure state: the screens only send answers and recordings in.
 */
import { CORRECT_SCORE_THRESHOLD } from './attempt'
import type { Sound } from './sounds'
import type { RunResult, Stars } from './stars'

export const LISTEN_ROUNDS = 5
/** Per-phone error confidence above which the target sound counts as missed. */
export const SOUND_MISS_CONFIDENCE = 0.25
/** Share of the target sounds in the boss sentence that must be heard. */
export const SENTENCE_HIT_RATIO = 0.75
/** Misses on one word before the learner may leave it for later. */
export const SKIP_AFTER_MISSES = 2

/** Both conditions of a tier must hold. A perfect speaking run takes one attempt per line. */
export const SOUND_STAR_RULES = {
  three: { minListen: 4, extraAttempts: 2 },
  two: { minListen: 3, extraAttempts: 6 },
} as const

interface PhoneReport {
  expected: string
  heard: string
  confidence: number
  /** The scorer accepts the sound, for instance when an extra one came out next to it. */
  said?: boolean
}

/** The part of a pronunciation analysis the sound check looks at. */
export interface SoundAnalysis {
  score: number
  differences: {
    expected_phones: readonly (readonly string[])[]
    /** Per word; empty when the word was said exactly. Absent in older results. */
    phone_reports?: readonly (readonly PhoneReport[])[]
    errors: readonly { position: number; phones: readonly PhoneReport[] }[]
  }
}

export interface SoundCheck {
  /** Times the target sound occurs in the text. */
  total: number
  /** Occurrences that were heard. */
  hits: number
  /** What was heard instead of the first missed one: '' for nothing, null when none was missed. */
  heardInstead: string | null
  /** Positions of the words where the sound was missed. */
  missedWords: number[]
}

/** Whether each occurrence of `phone` in the text was heard. */
export function checkSound(analysis: SoundAnalysis, phone: string): SoundCheck {
  const { expected_phones, phone_reports, errors } = analysis.differences
  const check: SoundCheck = { total: 0, hits: 0, heardInstead: null, missedWords: [] }
  expected_phones.forEach((phones, position) => {
    const count = phones.filter((p) => p === phone).length
    if (!count) return
    const reports =
      phone_reports?.[position] ?? errors.find((e) => e.position === position)?.phones ?? []
    if (!reports.length) {
      check.total += count
      check.hits += count
      return
    }
    // The scorer may have matched an accepted variant of the word that has no such sound.
    const mine = reports.filter((r) => r.expected === phone)
    for (const r of mine) {
      check.total++
      if (r.said || r.heard === phone || r.confidence <= SOUND_MISS_CONFIDENCE) check.hits++
      else {
        check.heardInstead ??= r.heard
        if (!check.missedWords.includes(position)) check.missedWords.push(position)
      }
    }
  })
  return check
}

export type LineKind = 'word' | 'sentence'
export type Verdict = 'passed' | 'sound' | 'unclear'

/** `sound`: the target sound was missed. `unclear`: the sound was fine but the rest was not. */
export function judgeLine(kind: LineKind, score: number, check: SoundCheck): Verdict {
  const needed = kind === 'word' ? check.total : Math.ceil(check.total * SENTENCE_HIT_RATIO)
  if (check.total === 0 || check.hits < needed) return 'sound'
  return score >= CORRECT_SCORE_THRESHOLD ? 'passed' : 'unclear'
}

export interface ListenRound {
  words: readonly [string, string]
  /** Index into `words` of the one that is played. */
  answer: 0 | 1
}

/** Random rounds over the sound's pairs; every pair is used before any repeats. */
export function listenRounds(sound: Sound, random: () => number = Math.random): ListenRound[] {
  const order = sound.pairs.map((pair) => ({ pair, key: random() })).sort((a, b) => a.key - b.key)
  return Array.from({ length: LISTEN_ROUNDS }, (_, i) => {
    const [target, other] = order[i % order.length]!.pair
    const words: [string, string] = random() < 0.5 ? [target, other] : [other, target]
    return { words, answer: random() < 0.5 ? 0 : 1 }
  })
}

export type SoundStage = 'meet' | 'listen' | 'say' | 'boss' | 'done'

export const SOUND_STAGES = ['meet', 'listen', 'say', 'boss'] as const

export interface SoundRun {
  stage: SoundStage
  rounds: readonly ListenRound[]
  /** One entry per answered listening round. */
  answers: readonly boolean[]
  words: readonly string[]
  /** Words still to be said; the first is the current one. */
  queue: readonly string[]
  /** Misses on the current line since it became current. */
  misses: number
  /** Every checked recording of the run. */
  attempts: number
  /** Scores of the recordings that passed. */
  scores: readonly number[]
}

export const newSoundRun = (sound: Sound, random?: () => number): SoundRun => ({
  stage: 'meet',
  rounds: listenRounds(sound, random),
  answers: [],
  words: sound.words,
  queue: sound.words,
  misses: 0,
  attempts: 0,
  scores: [],
})

export type SoundRunEvent =
  | { type: 'start' }
  | { type: 'answer'; choice: 0 | 1 }
  /** Leaves the listening stage once every round is answered. */
  | { type: 'to-say' }
  | { type: 'attempt'; verdict: Verdict; score: number }
  /** Moves on after a passed line (the screen shows the praise first). */
  | { type: 'advance' }
  | { type: 'later' }

/** True once the current line has passed and is waiting for `advance`. */
export function lineDone(run: SoundRun): boolean {
  const passed = run.scores.length
  if (run.stage === 'say') return passed > run.words.length - run.queue.length
  return run.stage === 'boss' && passed > run.words.length
}

export function soundRunReducer(run: SoundRun, event: SoundRunEvent): SoundRun {
  switch (event.type) {
    case 'start':
      return run.stage === 'meet' ? { ...run, stage: 'listen' } : run
    case 'answer': {
      const round = run.rounds[run.answers.length]
      if (run.stage !== 'listen' || !round) return run
      return { ...run, answers: [...run.answers, event.choice === round.answer] }
    }
    case 'to-say':
      return run.stage === 'listen' && run.answers.length === run.rounds.length
        ? { ...run, stage: 'say' }
        : run
    case 'attempt': {
      if ((run.stage !== 'say' && run.stage !== 'boss') || lineDone(run)) return run
      const attempts = run.attempts + 1
      return event.verdict === 'passed'
        ? { ...run, attempts, scores: [...run.scores, event.score] }
        : { ...run, attempts, misses: run.misses + 1 }
    }
    case 'advance': {
      if (!lineDone(run)) return run
      if (run.stage === 'boss') return { ...run, stage: 'done' }
      const queue = run.queue.slice(1)
      return { ...run, queue, misses: 0, stage: queue.length ? 'say' : 'boss' }
    }
    case 'later': {
      if (run.stage !== 'say' || lineDone(run) || !canSkip(run)) return run
      const [first, ...rest] = run.queue
      return { ...run, queue: [...rest, first!], misses: 0 }
    }
  }
}

export const canSkip = (run: SoundRun): boolean =>
  run.stage === 'say' && run.queue.length > 1 && run.misses >= SKIP_AFTER_MISSES

export const listenScore = (run: SoundRun): number => run.answers.filter(Boolean).length

export function soundStars(listen: number, attempts: number, lines: number): Stars {
  const { three, two } = SOUND_STAR_RULES
  if (listen >= three.minListen && attempts <= lines + three.extraAttempts) return 3
  if (listen >= two.minListen && attempts <= lines + two.extraAttempts) return 2
  return 1
}

/** What a finished run earned, or null while it is still running. */
export function soundRunResult(run: SoundRun): RunResult | null {
  if (run.stage !== 'done' || !run.scores.length) return null
  return {
    stars: soundStars(listenScore(run), run.attempts, run.words.length + 1),
    avgScore: run.scores.reduce((a, b) => a + b, 0) / run.scores.length,
    bestScore: Math.max(...run.scores),
    attempts: run.attempts,
  }
}
