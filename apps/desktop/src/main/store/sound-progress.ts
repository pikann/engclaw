import type Database from 'better-sqlite3'
import type { SoundProgressEntry } from '@engclaw/ipc-contract'
import {
  isNewBest,
  mergeProgress,
  recordResult,
  soundState,
  type ChapterProgress,
  type RunResult,
  type Stars,
} from '@engclaw/game'

interface Row {
  sound_id: string
  stars: number
  avg_score: number
  best_score: number
  attempts: number
  first_passed_at: number
  last_passed_at: number
}

const toEntry = (r: Row): SoundProgressEntry => ({
  sound: r.sound_id,
  stars: r.stars as Stars,
  avgScore: r.avg_score,
  bestScore: r.best_score,
  attempts: r.attempts,
  firstPassedAt: r.first_passed_at,
  lastPassedAt: r.last_passed_at,
})

const toProgress = (e: SoundProgressEntry): ChapterProgress => ({
  stars: e.stars,
  avgScore: e.avgScore,
  bestScore: e.bestScore,
  attempts: e.attempts,
  firstPassedAt: e.firstPassedAt,
  lastPassedAt: e.lastPassedAt,
})

/** IPA learning progress, one row per passed sound. A sound can only gain stars, never lose them. */
export class SoundProgressStore {
  constructor(
    private readonly db: Database.Database,
    private readonly now: () => number = Date.now,
  ) {}

  private write(sound: string, p: ChapterProgress): void {
    this.db
      .prepare(
        `INSERT INTO sound_progress (sound_id, stars, avg_score, best_score, attempts, first_passed_at, last_passed_at)
         VALUES (@sound, @stars, @avgScore, @bestScore, @attempts, @firstPassedAt, @lastPassedAt)
         ON CONFLICT(sound_id) DO UPDATE SET stars = excluded.stars, avg_score = excluded.avg_score,
           best_score = excluded.best_score, attempts = excluded.attempts,
           first_passed_at = excluded.first_passed_at, last_passed_at = excluded.last_passed_at`,
      )
      .run({ sound, ...p })
  }

  get(sound: string): SoundProgressEntry | null {
    const row = this.db.prepare('SELECT * FROM sound_progress WHERE sound_id = ?').get(sound) as
      Row | undefined
    return row ? toEntry(row) : null
  }

  list(): SoundProgressEntry[] {
    return (this.db.prepare('SELECT * FROM sound_progress ORDER BY sound_id').all() as Row[]).map(
      toEntry,
    )
  }

  isUnlocked(sound: string): boolean {
    return soundState(sound, new Set(this.list().map((e) => e.sound))) !== 'locked'
  }

  /** Stores a passed run, keeping the best stars and scores. */
  record(
    sound: string,
    result: RunResult,
  ): { progress: SoundProgressEntry; previous: SoundProgressEntry | null; improved: boolean } {
    return this.db.transaction(() => {
      const previous = this.get(sound)
      const next = recordResult(previous ? toProgress(previous) : null, result, this.now())
      this.write(sound, next)
      return {
        progress: { sound, ...next },
        previous,
        improved: isNewBest(previous, result),
      }
    })()
  }

  /** Merges imported entries (best of both). */
  merge(entries: readonly SoundProgressEntry[]): void {
    for (const e of entries) {
      const prev = this.get(e.sound)
      this.write(e.sound, prev ? mergeProgress(toProgress(prev), toProgress(e)) : toProgress(e))
    }
  }

  clear(): void {
    this.db.prepare('DELETE FROM sound_progress').run()
  }
}
