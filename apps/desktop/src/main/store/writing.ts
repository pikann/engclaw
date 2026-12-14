import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import {
  WritingAttempt,
  WritingFeedback,
  WritingPiece,
  WritingSummary,
  type WritingSaveRequest,
} from '@engclaw/ipc-contract'

const PREVIEW_CHARS = 140

type Row = Record<string, unknown>

function readAttempt(row: Row): WritingAttempt | null {
  try {
    return (
      WritingAttempt.safeParse({
        ...row,
        feedback: WritingFeedback.parse(JSON.parse(String(row['feedback']))),
      }).data ?? null
    )
  } catch {
    return null
  }
}

const ATTEMPT_COLUMNS = 'id, created_at AS createdAt, text, feedback, rewrite'
const PIECE_COLUMNS =
  'id, type, question, figure, draft, created_at AS createdAt, updated_at AS updatedAt'

/** Pieces of writing, their drafts and every checked attempt (ENGC-323). */
export class WritingStore {
  constructor(private readonly db: Database.Database) {}

  /** Creates or updates a piece; saving what is already there changes nothing. */
  save({ id, type, question, figure, draft }: WritingSaveRequest): void {
    const now = Date.now()
    this.db
      .prepare(
        `INSERT INTO writing (id, type, question, figure, draft, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           type = excluded.type, question = excluded.question, figure = excluded.figure,
           draft = excluded.draft, updated_at = excluded.updated_at
         WHERE writing.type IS NOT excluded.type OR writing.question IS NOT excluded.question
           OR writing.figure IS NOT excluded.figure OR writing.draft IS NOT excluded.draft`,
      )
      .run(id, type, question, figure, draft, now, now)
  }

  /** Last written or checked first; a row this version cannot read is left out. */
  list(): WritingSummary[] {
    const rows = this.db
      .prepare(
        `SELECT ${PIECE_COLUMNS},
           MAX(updated_at, COALESCE((SELECT MAX(created_at) FROM writing_attempt WHERE writing_id = writing.id), 0))
           AS activeAt
         FROM writing ORDER BY activeAt DESC, rowid DESC`,
      )
      .all() as Row[]
    return rows.flatMap((row) => {
      const attempts = this.attempts(String(row['id']))
      const parsed = WritingSummary.safeParse({
        ...row,
        updatedAt: row['activeAt'],
        preview: String(row['draft']).slice(0, PREVIEW_CHARS),
        attempts: attempts.length,
        overall: attempts.at(-1)?.feedback.overall ?? null,
      })
      return parsed.success ? [parsed.data] : []
    })
  }

  get(id: string): WritingPiece | null {
    const row = this.db.prepare(`SELECT ${PIECE_COLUMNS} FROM writing WHERE id = ?`).get(id) as
      Row | undefined
    if (!row) return null
    return WritingPiece.safeParse({ ...row, attempts: this.attempts(id) }).data ?? null
  }

  /** Oldest first. */
  private attempts(writingId: string): WritingAttempt[] {
    const rows = this.db
      .prepare(
        `SELECT ${ATTEMPT_COLUMNS} FROM writing_attempt WHERE writing_id = ? ORDER BY created_at, rowid`,
      )
      .all(writingId) as Row[]
    return rows.flatMap((row) => readAttempt(row) ?? [])
  }

  /** An attempt and the piece it belongs to. */
  attempt(id: string): { attempt: WritingAttempt; piece: WritingPiece } | null {
    const row = this.db.prepare('SELECT writing_id FROM writing_attempt WHERE id = ?').get(id) as
      { writing_id: string } | undefined
    const piece = row ? this.get(row.writing_id) : null
    const attempt = piece?.attempts.find((a) => a.id === id)
    return piece && attempt ? { piece, attempt } : null
  }

  /**
   * Null when the piece was deleted while it was being checked. The piece itself is left alone: its
   * time says when it was last edited, which decides whose draft wins between two computers.
   */
  addAttempt(writingId: string, text: string, feedback: WritingFeedback): WritingAttempt | null {
    if (!this.db.prepare('SELECT 1 FROM writing WHERE id = ?').get(writingId)) return null
    const attempt = { id: randomUUID(), createdAt: Date.now(), text, feedback, rewrite: null }
    this.db
      .prepare(
        'INSERT INTO writing_attempt (id, writing_id, created_at, text, feedback) VALUES (?, ?, ?, ?, ?)',
      )
      .run(attempt.id, writingId, attempt.createdAt, text, JSON.stringify(feedback))
    return attempt
  }

  setRewrite(attemptId: string, rewrite: string): void {
    this.db.prepare('UPDATE writing_attempt SET rewrite = ? WHERE id = ?').run(rewrite, attemptId)
  }

  remove(id: string): void {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM writing_attempt WHERE writing_id = ?').run(id)
      this.db.prepare('DELETE FROM writing WHERE id = ?').run(id)
    })()
  }

  clear(): void {
    this.db.prepare('DELETE FROM writing_attempt').run()
    this.db.prepare('DELETE FROM writing').run()
  }
}
