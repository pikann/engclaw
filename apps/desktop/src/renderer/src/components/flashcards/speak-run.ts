import type { DeckCard } from '@engclaw/ipc-contract'
import { checkedParts, isCheckLanguage } from '@/lib/word-check'

/** A card the Speak tab can check: a language with pronunciation checking and something to say. */
export const speakable = (card: Pick<DeckCard, 'text' | 'language'>): boolean =>
  isCheckLanguage(card.language) && checkedParts(card.text, card.language).length > 0

/** The cards to practise, in order, and how many were left out. */
export function splitSpeakable<C extends Pick<DeckCard, 'text' | 'language'>>(
  cards: readonly C[],
): { cards: C[]; skipped: number } {
  const kept = cards.filter(speakable)
  return { cards: kept, skipped: cards.length - kept.length }
}

/** One pass through a list of cards: where the learner is, and how each checked card went. */
export interface SpeakRun {
  ids: number[]
  index: number
  /** Last attempt per card id. A retry replaces it. */
  results: Record<number, SpeakResult>
  done: boolean
}

export interface SpeakResult {
  passed: boolean
  score: number
}

export type SpeakAction =
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'goto'; index: number }
  | { type: 'result'; id: number; passed: boolean; score: number }
  | { type: 'restart'; ids: number[] }

/** A run over `ids`, starting at the card `at` when it is one of them. */
export const startRun = (ids: readonly number[], at?: number): SpeakRun => ({
  ids: [...ids],
  index: Math.max(0, at === undefined ? 0 : ids.indexOf(at)),
  results: {},
  done: ids.length === 0,
})

export function speakRun(run: SpeakRun, action: SpeakAction): SpeakRun {
  switch (action.type) {
    case 'next':
      if (run.done) return run
      return run.index + 1 < run.ids.length
        ? { ...run, index: run.index + 1 }
        : { ...run, done: true }
    case 'previous':
      if (run.done) return { ...run, done: false }
      return run.index > 0 ? { ...run, index: run.index - 1 } : run
    case 'goto':
      return action.index >= 0 && action.index < run.ids.length
        ? { ...run, index: action.index, done: false }
        : run
    case 'result':
      if (!run.ids.includes(action.id)) return run
      return {
        ...run,
        results: { ...run.results, [action.id]: { passed: action.passed, score: action.score } },
      }
    case 'restart':
      return startRun(action.ids)
  }
}

/**
 * The end of a run: how many cards were checked, those whose last attempt did not pass, and the
 * average of the last scores (null when nothing was checked).
 */
export function runSummary(run: SpeakRun): {
  practised: number
  weak: number[]
  average: number | null
} {
  const checked = run.ids.filter((id) => id in run.results)
  const scores = checked.map((id) => run.results[id]!.score)
  return {
    practised: checked.length,
    weak: checked.filter((id) => !run.results[id]!.passed),
    average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
  }
}
