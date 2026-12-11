import type Database from 'better-sqlite3'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SyncStore } from '../store/sync'
import type { SyncClient, SyncFailure } from './client'

/** One recording is at most this many bytes (the server refuses more): about 2.5 minutes of 16 kHz mono audio. */
export const MAX_RECORDING_BYTES = 5 << 20
/** A run does this much at most, so one sync never holds the connection for long. */
const BATCH = 20

export interface RecordingsDeps {
  db: Database.Database
  sync: SyncStore
  client: SyncClient
  /** Where `<attemptId>.wav` files are kept. */
  audioDir: string
  /** The person's switch (Settings > Sync). Off by default. */
  enabled: () => boolean
}

/**
 * Practice recordings (ENGC-287, design "Recordings"): only when the person switched them on, each at most 5 MB.
 * This computer's recordings go up once, and the recordings of attempts that arrived from other computers come
 * down. The rows themselves travel in the ordinary sync; here is only the audio.
 */
export class RecordingSync {
  constructor(private readonly deps: RecordingsDeps) {}

  /** Notes that the cloud may hold the recording of an attempt that has none here. */
  noteRemote(attemptId: string): void {
    const { db } = this.deps
    const row = db.prepare('SELECT has_audio FROM attempts WHERE id = ?').get(attemptId) as
      { has_audio: number } | undefined
    if (row && row.has_audio === 0)
      db.prepare(
        "INSERT OR IGNORE INTO sync_recording (attempt_id, state) VALUES (?, 'remote')",
      ).run(attemptId)
  }

  /** Uploads and downloads what is due. Returns the failure that stopped it, and what it moved. */
  async run(): Promise<{ failure: SyncFailure | null; up: number; down: number }> {
    if (!this.deps.enabled()) return { failure: null, up: 0, down: 0 }
    const up = await this.upload()
    if (up.failure) return { failure: up.failure, up: up.count, down: 0 }
    const down = await this.download()
    return { failure: down.failure, up: up.count, down: down.count }
  }

  private async upload(): Promise<{ count: number; failure: SyncFailure | null }> {
    const { db, client, audioDir } = this.deps
    const due = db
      .prepare(
        `SELECT id FROM attempts WHERE has_audio = 1
           AND id NOT IN (SELECT attempt_id FROM sync_recording) LIMIT ?`,
      )
      .all(BATCH) as { id: string }[]
    const mark = db.prepare(
      'INSERT OR REPLACE INTO sync_recording (attempt_id, state) VALUES (?, ?)',
    )
    let count = 0
    for (const { id } of due) {
      const path = join(audioDir, `${id}.wav`)
      const bytes = existsSync(path) ? statSync(path).size : 0
      // No file, or one the server would refuse: it stays on this computer, and is not asked about again.
      if (bytes < 1 || bytes > MAX_RECORDING_BYTES) {
        mark.run(id, 'skipped')
        continue
      }
      const link = await client.uploadUrl(id, bytes)
      if (!link.ok) return { count, failure: link }
      const failure = await client.putBlob(link.value, readFileSync(path))
      if (failure) return { count, failure }
      mark.run(id, 'uploaded')
      count++
    }
    return { count, failure: null }
  }

  private async download(): Promise<{ count: number; failure: SyncFailure | null }> {
    const { db, sync, client, audioDir } = this.deps
    const due = db
      // The ones asked about longest ago first: recordings that never come (the other computer kept it, or skipped it)
      // must not fill every batch and starve those that do.
      .prepare(
        "SELECT attempt_id AS id FROM sync_recording WHERE state = 'remote' ORDER BY tried_at, attempt_id LIMIT ?",
      )
      .all(BATCH) as { id: string }[]
    let count = 0
    for (const { id } of due) {
      const link = await client.downloadUrl(id)
      if (!link.ok) {
        // Not uploaded yet by the computer that made it: try again on a later sync.
        if (link.code === 'FAILED' && link.status === 404) {
          db.prepare('UPDATE sync_recording SET tried_at = ? WHERE attempt_id = ?').run(
            Date.now(),
            id,
          )
          continue
        }
        return { count, failure: link }
      }
      const blob = await client.getBlob(link.value)
      if (!blob.ok) return { count, failure: blob }
      if (blob.value.byteLength < 1 || blob.value.byteLength > MAX_RECORDING_BYTES) {
        db.prepare("UPDATE sync_recording SET state = 'skipped' WHERE attempt_id = ?").run(id)
        continue
      }
      mkdirSync(audioDir, { recursive: true })
      writeFileSync(join(audioDir, `${id}.wav`), blob.value)
      // The attempt row already travelled: only this computer's flag changes, so nothing is recorded to push.
      sync.quietly(() => {
        db.prepare('UPDATE attempts SET has_audio = 1 WHERE id = ?').run(id)
        db.prepare("UPDATE sync_recording SET state = 'uploaded' WHERE attempt_id = ?").run(id)
      })
      count++
    }
    return { count, failure: null }
  }
}
