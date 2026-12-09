import type Database from 'better-sqlite3'
import type { SyncStore } from '../store/sync'
import type { SyncClient, SyncFailure } from './client'
import type { RecordingSync } from './recordings'
import {
  APPLY_ORDER,
  TABLES,
  TABLE_BY_NAME,
  requeueAll,
  wireKey,
  type Applied,
  type WireChange,
} from './tables'

/** How much is on one side: for the first-sync question. */
export interface Counts {
  cards: number
  sets: number
  items: number
}

export type SyncState = 'off' | 'idle' | 'syncing' | 'offline' | 'error'

/** What the renderer may know: how it is going, never the data. */
export interface SyncStatus {
  state: SyncState
  /** When the last sync finished without an error, in ms since the epoch. */
  lastSyncedAt: number | null
  /** Changes on this computer not yet in the cloud. */
  pending: number
  /** The last failure, until a sync succeeds. */
  error: 'NETWORK' | 'AUTH' | 'QUOTA' | 'BUSY' | 'FAILED' | null
  quota: { limit: string; max: number } | null
}

export interface SyncEngineDeps {
  db: Database.Database
  sync: SyncStore
  client: SyncClient
  /** Audio of practice attempts; absent when this build does not sync recordings. */
  recordings?: RecordingSync
  now?: () => number
  /** Tables left out, for what the person switched off (translations). */
  skip?: () => ReadonlySet<string>
  onStatus?: (status: SyncStatus) => void
  /** How long changes wait for more before a sync starts. */
  debounceMs?: number
  /** First wait after a failure; it doubles up to `maxBackoffMs`. */
  backoffMs?: number
  maxBackoffMs?: number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (t: unknown) => void
}

const PUSH_CHANGES = 99
const PULL_PAGE = 200
/** A change of 100 KB is the most the server takes; a row bigger than that stays on this computer. */
const MAX_CHANGE_BYTES = 100 << 10

/**
 * Keeps this computer and the cloud copy equal (ENGC-287): pushes the journal, pulls what others changed, one run
 * at a time. Nothing leaves while signed out (`tracking` is off), a failed run is retried with a growing wait, and a
 * run that is stopped half way continues from the journal and the pull position, which change only with the data.
 */
export class SyncEngine {
  private running: Promise<void> | null = null
  private again = false
  private timer: unknown = null
  private failures = 0
  private lastSyncedAt: number | null = null
  private error: SyncStatus['error'] = null
  private quota: SyncStatus['quota'] = null
  private state: SyncState = 'off'
  private stopped = true

  constructor(private readonly deps: SyncEngineDeps) {}

  status(): SyncStatus {
    const tracking = this.deps.sync.state().tracking
    return {
      state: tracking ? this.state : 'off',
      lastSyncedAt: this.lastSyncedAt,
      pending: tracking ? this.deps.sync.pendingCount() : 0,
      error: this.error,
      quota: this.quota,
    }
  }

  /** Begins syncing: runs now, and again after each change and each wait. Needs tracking to be on. */
  start(): void {
    this.stopped = false
    this.state = 'idle'
    this.request(0)
  }

  /**
   * Joins an account on a computer that may already have data (the first sync). Everything here is queued, the
   * cloud's copy is pulled and merged first (the better copy of a card stays, sets of the same name become one,
   * progress and logs are combined, nothing is deleted), what the cloud already has is dropped from the queue, and the
   * rest goes up. A backup of the database is made before anything changes. Safe to repeat; it continues if stopped.
   */
  async join(accountId: string, backup: () => Promise<void>): Promise<SyncFailure | null> {
    const { sync, client, db } = this.deps
    const was = sync.state()
    // Already joined with this account and merged: joining again would only redo the merge and bring back what was
    // deleted since. Sync as usual instead.
    if (was.tracking && was.accountId === accountId && !was.merging) {
      this.start()
      return null
    }
    const status = await client.status()
    if (!status.ok) return status
    // A computer with nothing on it has nothing to lose.
    // The default set and the settings are on every computer: they are not what is worth a backup.
    const hasData = TABLES.some(
      (t) =>
        t.name !== 'settings' &&
        (
          db
            .prepare(
              `SELECT COUNT(*) n FROM ${t.name}${t.name === 'deck_set' ? ' WHERE is_default = 0' : ''}`,
            )
            .get() as { n: number }
        ).n > 0,
    )
    if (hasData) await backup()
    db.transaction(() => {
      sync.startTracking(accountId, status.value.epoch, true)
      requeueAll(db)
    })()
    this.start()
    return null
  }

  /** What is on each side, as counts: for the question "Combine them?". Changes nothing. */
  async inspect(): Promise<{ cloud: Counts; local: Counts } | SyncFailure> {
    const { client, db } = this.deps
    const cloud: Counts = { cards: 0, sets: 0, items: 0 }
    const live = new Map<string, string>()
    let since = 0
    for (;;) {
      const res = await client.pull(since, 500)
      if (!res.ok) return res
      for (const c of res.value.changes) {
        const id = `${c.table}\u0000${c.key}`
        if (c.deleted) live.delete(id)
        else live.set(id, c.table)
      }
      since = res.value.nextSeq
      if (!res.value.more) break
    }
    for (const [id, table] of live) {
      cloud.items++
      if (table === 'card') cloud.cards++
      // The default set exists on every computer, so it is not "a set" of the account.
      if (table === 'deck_set' && !id.endsWith('\u0000default')) cloud.sets++
    }
    const count = (sql: string): number => (db.prepare(sql).get() as { n: number }).n
    let items = 0
    for (const t of TABLES) items += count(`SELECT COUNT(*) n FROM ${t.name}`)
    return {
      cloud,
      local: {
        cards: count('SELECT COUNT(*) n FROM card'),
        sets: count('SELECT COUNT(*) n FROM deck_set WHERE is_default = 0'),
        items,
      },
    }
  }

  /** Sign-out: nothing more runs. A run in progress is let finish its step but sends nothing further. */
  stop(): void {
    this.stopped = true
    this.cancelTimer()
    this.failures = 0
    this.error = null
    this.quota = null
    this.lastSyncedAt = null
    this.state = 'off'
    this.emit()
  }

  /** Something changed on this computer: sync soon, once for a burst of changes. */
  changed(): void {
    if (!this.stopped) this.request(this.deps.debounceMs ?? 5000)
  }

  /** "Sync now". Resolves when the run that includes this request is over. */
  async syncNow(): Promise<SyncStatus> {
    if (!this.stopped) {
      this.cancelTimer()
      await this.run()
    }
    return this.status()
  }

  private request(delayMs: number): void {
    this.cancelTimer()
    const set = this.deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
    this.timer = set(() => {
      this.timer = null
      void this.run()
    }, delayMs)
  }

  private cancelTimer(): void {
    if (this.timer !== null)
      (this.deps.clearTimer ?? ((t) => clearTimeout(t as NodeJS.Timeout)))(this.timer)
    this.timer = null
  }

  private emit(): void {
    this.deps.onStatus?.(this.status())
  }

  /** One run at a time: a request while one is going makes it go round once more when it ends. */
  private run(): Promise<void> {
    if (this.stopped || !this.deps.sync.state().tracking) return Promise.resolve()
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.cycle().finally(() => {
      this.running = null
      if (this.again && !this.stopped) {
        this.again = false
        this.request(0)
      }
    })
    return this.running
  }

  private async cycle(): Promise<void> {
    this.state = 'syncing'
    this.emit()
    // A change that cannot be applied or sent is a failure to report and to retry, not a run that never ends.
    const failure = await this.sync().catch((): SyncFailure => ({ code: 'FAILED', status: 0 }))
    if (this.stopped) return
    if (!failure) {
      this.failures = 0
      this.error = null
      this.quota = null
      this.state = 'idle'
      this.lastSyncedAt = (this.deps.now ?? Date.now)()
      this.emit()
      return
    }
    this.error = failure.code
    this.quota = failure.code === 'QUOTA' ? { limit: failure.limit, max: failure.max } : null
    this.state = failure.code === 'NETWORK' ? 'offline' : 'error'
    this.emit()
    // A refused sign-in or a full plan waits for the person; anything else comes back by itself.
    if (failure.code === 'AUTH' || failure.code === 'QUOTA') return
    const base = this.deps.backoffMs ?? 5000
    const wait = Math.min(
      this.deps.maxBackoffMs ?? 15 * 60_000,
      Math.max(failure.code === 'BUSY' ? failure.retryAfterMs : 0, base * 2 ** this.failures),
    )
    this.failures++
    this.request(wait)
  }

  /** Pull, then push, until neither has anything. Returns the failure that stopped it. */
  private async sync(): Promise<SyncFailure | null> {
    const { sync } = this.deps
    for (let round = 0; round < 100; round++) {
      if (this.stopped || !sync.state().tracking) return null
      // Pull first: what others did is merged before this computer's changes go up, so a record or progress that
      // changed on both is combined here and sent once, not overwritten in the cloud and repaired later.
      const pulled = await this.pull()
      if (pulled.failure) return pulled.failure
      const pushed = await this.push()
      if (pushed.failure) return pushed.failure
      // A pull can merge rows that must go back (progress); go round until quiet.
      if (!pushed.sent && !pulled.touched) break
    }
    // The audio follows the rows, once they are in order.
    for (let round = 0; round < 20 && this.deps.recordings; round++) {
      const moved = await this.deps.recordings.run()
      if (moved.failure) return moved.failure
      if (moved.up + moved.down === 0) break
    }
    return null
  }

  private async push(): Promise<{ sent: number; failure?: SyncFailure }> {
    const { sync, client, db } = this.deps
    const skip = this.deps.skip?.() ?? new Set<string>()
    let sent = 0
    for (;;) {
      if (this.stopped) return { sent }
      const entries = sync.pending(PUSH_CHANGES)
      if (entries.length === 0) return { sent }
      const changes: WireChange[] = []
      for (const e of entries) {
        const spec = TABLE_BY_NAME.get(e.table)
        if (!spec || skip.has(e.table)) continue
        const row = e.op === 'delete' ? null : spec.read(db, e.key)
        if (row === null) {
          changes.push({ table: e.table, key: wireKey(e.key), deleted: true })
        } else if (JSON.stringify(row).length <= MAX_CHANGE_BYTES) {
          changes.push({ table: e.table, key: wireKey(e.key), data: row })
        }
      }
      if (changes.length > 0) {
        const res = await client.push(changes)
        if (!res.ok) return { sent, failure: res }
        sent += changes.length
      }
      // Every entry of this pass is settled: sent, or one that is not sent (a table that is off, a row too big).
      sync.markPushed(entries[entries.length - 1]!.seq)
      this.emit()
    }
  }

  private async pull(): Promise<{ touched: number; failure?: SyncFailure }> {
    const { sync, client, db } = this.deps
    let touched = 0
    for (;;) {
      if (this.stopped) return { touched }
      const state = sync.state()
      const res = await client.pull(state.pulledSeq, PULL_PAGE)
      if (!res.ok) return { touched, failure: res }
      const page = res.value
      if (state.epoch !== null && state.epoch !== page.epoch) {
        // The cloud copy was erased or reset: what is here is the only copy now, so send all of it again.
        db.transaction(() => {
          sync.reset()
          sync.setCursor(0, page.epoch)
          requeueAll(db)
        })()
        return { touched: touched + 1 }
      }
      const first = state.merging
      const skip = this.deps.skip?.() ?? new Set<string>()
      const pending = sync.pendingKeys()
      const merged: { table: string; key: string }[] = []
      // One transaction per page: the changes and the position they reach are stored together, so a run that is
      // stopped anywhere continues from a consistent place.
      sync.quietly(() => {
        const ordered = [...page.changes].sort(
          (a, b) =>
            (APPLY_ORDER.get(a.table) ?? 99) - (APPLY_ORDER.get(b.table) ?? 99) || a.seq - b.seq,
        )
        const wireToLocal = new Map<string, Map<string, string>>()
        for (const c of ordered) {
          const spec = TABLE_BY_NAME.get(c.table)
          if (!spec || skip.has(c.table)) continue
          if (c.deleted) {
            // Joining never removes what is on this computer: a delete in the cloud is only news after the merge.
            if (first) continue
            const key = this.localKey(wireToLocal, c.table, c.key)
            // Something here changed since: it is the later word, and it is pushed next.
            if (key !== null && !pending.has(`${c.table}\u0000${key}`)) spec.remove(db, key)
            continue
          }
          const data = c.data ?? {}
          const key = typeof data['key'] === 'string' ? data['key'] : c.key
          if (wireKey(key) !== c.key) continue
          // A record changed here and not yet pushed is newer than any copy of it that comes back.
          if (!first && spec.kind === 'record' && pending.has(`${c.table}\u0000${key}`)) continue
          const result: Applied = spec.put(db, key, data, first)
          if (result === 'merged' || result === 'kept') merged.push({ table: c.table, key })
          // Taken as the cloud has it: this computer has nothing more to say about it.
          else if (first && (result === 'put' || (spec.kind === 'log' && result === 'skipped')))
            sync.settle(c.table, key)
          // An attempt that has a recording in the cloud (its row says so) and none here.
          if (c.table === 'attempts' && data['has_audio'] === 1)
            this.deps.recordings?.noteRemote(key)
        }
        sync.setCursor(page.nextSeq, page.epoch)
        if (first && !page.more) sync.finishMerge()
      })
      for (const m of merged) sync.touch(m.table, m.key)
      touched += merged.length
      if (!page.more) return { touched }
    }
  }

  private localKey(
    cache: Map<string, Map<string, string>>,
    table: string,
    wire: string,
  ): string | null {
    let byWire = cache.get(table)
    if (!byWire) {
      byWire = new Map()
      const spec = TABLE_BY_NAME.get(table)
      if (spec) {
        const rows = this.deps.db.prepare(`SELECT ${spec.key} AS k FROM ${table}`).all() as {
          k: string
        }[]
        for (const r of rows) byWire.set(wireKey(r.k), r.k)
      }
      cache.set(table, byWire)
    }
    return byWire.get(wire) ?? null
  }
}
