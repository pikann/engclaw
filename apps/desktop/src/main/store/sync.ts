import type Database from 'better-sqlite3'

/** One thing that changed since the last push: a row of `table` with this key was written, or was deleted. */
export interface JournalEntry {
  seq: number
  table: string
  key: string
  op: 'put' | 'delete'
}

export interface SyncState {
  deviceId: string
  /** True while changes are recorded, from the moment this computer joins an account. */
  tracking: boolean
  accountId: string | null
  /** The epoch of the cloud copy this computer last saw; a different one means it was reset. */
  epoch: number | null
  /** The last server position pulled. */
  pulledSeq: number
  /** True from joining an account until the first pull has merged what the cloud already holds. */
  merging: boolean
}

interface StateRow {
  device_id: string
  journal: number
  account_id: string | null
  epoch: number | null
  pulled_seq: number
  merging: number
}

/**
 * What the sync engine needs of the local database (ENGC-285). Triggers (migrations.ts) write `sync_journal` in the
 * transaction of each change, so no writer has to remember to. They record only while `tracking`: someone who never
 * signs in has an empty journal, and the first sync reads every row anyway.
 */
export class SyncStore {
  constructor(private readonly db: Database.Database) {}

  state(): SyncState {
    const row = this.db.prepare('SELECT * FROM sync_state WHERE id = 1').get() as StateRow
    return {
      deviceId: row.device_id,
      tracking: row.journal === 1,
      accountId: row.account_id,
      epoch: row.epoch,
      pulledSeq: row.pulled_seq,
      merging: row.merging === 1,
    }
  }

  /** Starts recording changes for an account. The caller merges what is already stored (the first sync). */
  startTracking(accountId: string, epoch: number, merge = false): void {
    this.db.transaction(() => {
      const state = this.state()
      // Another account has its own positions and nothing of this journal is its; a reset cloud copy (a new epoch)
      // has new positions too, so the old cursor must not carry over. Joining starts from nothing as well.
      if (merge || state.accountId !== accountId || (state.epoch !== null && state.epoch !== epoch))
        this.reset()
      this.db
        .prepare(
          'UPDATE sync_state SET journal = 1, account_id = ?, epoch = ?, merging = ? WHERE id = 1',
        )
        .run(accountId, epoch, merge ? 1 : 0)
    })()
  }

  /** Sign-out: nothing is recorded, and the positions and the journal are forgotten. The data stays. */
  stopTracking(): void {
    this.db.transaction(() => {
      this.reset()
      this.db
        .prepare(
          'UPDATE sync_state SET journal = 0, account_id = NULL, epoch = NULL, merging = 0 WHERE id = 1',
        )
        .run()
    })()
  }

  /** Forgets the journal and the positions, so that the next sync reads everything again. */
  reset(): void {
    this.db.exec('DELETE FROM sync_journal; DELETE FROM sync_recording;')
    this.db.prepare('UPDATE sync_state SET pulled_seq = 0 WHERE id = 1').run()
  }

  setCursor(pulledSeq: number, epoch: number): void {
    this.db
      .prepare('UPDATE sync_state SET pulled_seq = ?, epoch = ? WHERE id = 1')
      .run(pulledSeq, epoch)
  }

  /**
   * The changes to push, oldest first: one per row, the last thing that happened to it. A row that was written and
   * then deleted is a delete.
   */
  pending(limit: number): JournalEntry[] {
    const rows = this.db
      .prepare(
        `SELECT j.seq, j.tbl AS "table", j.key, j.op FROM sync_journal j
         WHERE j.seq = (SELECT MAX(seq) FROM sync_journal WHERE tbl = j.tbl AND key = j.key)
         ORDER BY j.seq LIMIT ?`,
      )
      .all(limit) as JournalEntry[]
    return rows
  }

  /** The `table:key` of every row with a change not yet pushed. */
  pendingKeys(): Set<string> {
    const rows = this.db.prepare('SELECT DISTINCT tbl, key FROM sync_journal').all() as {
      tbl: string
      key: string
    }[]
    return new Set(rows.map((r) => `${r.tbl}\u0000${r.key}`))
  }

  /** The cloud's copy of a row was taken as it is: nothing of it is left to push. */
  settle(table: string, key: string): void {
    this.db.prepare('DELETE FROM sync_journal WHERE tbl = ? AND key = ?').run(table, key)
  }

  /** The first pull has merged what the cloud held. */
  finishMerge(): void {
    this.db.prepare('UPDATE sync_state SET merging = 0 WHERE id = 1').run()
  }

  /** Records a change of a row that a pulled change altered (a merge), so that the merged result is pushed. */
  touch(table: string, key: string): void {
    this.db
      .prepare(
        `INSERT INTO sync_journal (tbl, key, op, at) VALUES (?, ?, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))`,
      )
      .run(table, key)
  }

  pendingCount(): number {
    return (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM sync_journal j
           WHERE j.seq = (SELECT MAX(seq) FROM sync_journal WHERE tbl = j.tbl AND key = j.key)`,
        )
        .get() as { n: number }
    ).n
  }

  /** The changes up to this journal position were accepted by the server. */
  markPushed(upToSeq: number): void {
    this.db.prepare('DELETE FROM sync_journal WHERE seq <= ?').run(upToSeq)
  }

  /**
   * Runs `fn` as one transaction in which nothing is recorded: for changes that come from the cloud, which must
   * not be pushed back, and for deleting all data.
   */
  quietly<T>(fn: () => T): T {
    return this.db.transaction(() => {
      const was = (
        this.db.prepare('SELECT journal FROM sync_state WHERE id = 1').get() as { journal: number }
      ).journal
      this.db.prepare('UPDATE sync_state SET journal = 0 WHERE id = 1').run()
      try {
        return fn()
      } finally {
        this.db.prepare('UPDATE sync_state SET journal = ? WHERE id = 1').run(was)
      }
    })()
  }
}
