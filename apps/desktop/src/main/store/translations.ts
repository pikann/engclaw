import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { TranslationHistoryItem, type TranslationHistoryEntry } from '@engclaw/ipc-contract'

export const TRANSLATION_HISTORY_LIMIT = 100

/** Recent translations, corrections and analyses, kept locally so reopening one costs nothing. */
export class TranslationStore {
  constructor(private readonly db: Database.Database) {}

  add(entry: TranslationHistoryEntry): void {
    const { text, context, source, target, result } = entry
    const kind = entry.kind ?? 'translation'
    this.db.transaction(() => {
      // Running the same request again moves it to the top instead of listing it twice.
      this.db
        .prepare(
          'DELETE FROM translation WHERE kind = ? AND text = ? AND context = ? AND source = ? AND target = ?',
        )
        .run(kind, text, context, source, target)
      this.db
        .prepare(
          'INSERT INTO translation (id, created_at, kind, text, context, source, target, result) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(randomUUID(), Date.now(), kind, text, context, source, target, JSON.stringify(result))
      this.db
        .prepare(
          'DELETE FROM translation WHERE rowid NOT IN (SELECT rowid FROM translation ORDER BY rowid DESC LIMIT ?)',
        )
        .run(TRANSLATION_HISTORY_LIMIT)
    })()
  }

  /** Newest first; a row this version cannot read is left out. */
  list(): TranslationHistoryItem[] {
    const rows = this.db
      .prepare(
        'SELECT id, created_at AS createdAt, kind, text, context, source, target, result FROM translation ORDER BY rowid DESC',
      )
      .all() as (Record<string, unknown> & { result: string })[]
    return rows.flatMap((row) => {
      try {
        const parsed = TranslationHistoryItem.safeParse({
          ...row,
          result: JSON.parse(row.result) as unknown,
        })
        return parsed.success ? [parsed.data] : []
      } catch {
        return []
      }
    })
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM translation WHERE id = ?').run(id)
  }

  clear(): void {
    this.db.prepare('DELETE FROM translation').run()
  }
}
