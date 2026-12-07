import type { Attempt, ChapterRun } from '@engclaw/game'
import type { GameProgressEntry, PronunciationResult } from '@engclaw/ipc-contract'
import type { ChapterAttemptSummary } from '@/lib/ask-agent'

/** A best result without the chapter number, so a flashcard's run fits too. */
type Best = Omit<GameProgressEntry, 'order'>

export interface ChapterSnapshot {
  run: ChapterRun
  last: { attempt: Attempt; result: PronunciationResult; samples: Float32Array } | null
  summaries: ChapterAttemptSummary[]
  best: Best | null
  outcome: { previous: Best | null; progress: Best; improved: boolean } | null
}

const snapshots = new Map<string, ChapterSnapshot>()

export const saveChapterSnapshot = (chapterId: string, s: ChapterSnapshot): void => {
  snapshots.set(chapterId, s)
}

export const peekChapterSnapshot = (chapterId: string): ChapterSnapshot | null =>
  snapshots.get(chapterId) ?? null

export const clearChapterSnapshot = (chapterId: string): void => {
  snapshots.delete(chapterId)
}
