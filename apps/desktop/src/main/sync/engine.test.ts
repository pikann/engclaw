import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openStore, type Store } from '../store'
import { SyncClient } from './client'
import { SyncEngine, type SyncStatus } from './engine'
import { RecordingSync } from './recordings'
import { SYNCED_SETTINGS, wireKey } from './tables'

/** The sync API as engclaw-infra serves it, in memory: a sequence, an epoch, entities, and the same limits. */
class FakeCloud {
  epoch = 1
  head = 0
  items = new Map<
    string,
    { seq: number; table: string; key: string; deleted: boolean; data?: unknown }
  >()
  calls: string[] = []
  blobs = new Map<string, Uint8Array>()
  registered = new Set<string>()
  recordingLimit = 100 << 20
  /** Fails the call with this status when it returns one. */
  fail:
    | ((
        call: string,
      ) => { status: number; body?: unknown; headers?: Record<string, string> } | null)
    | null = null

  fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const u = new URL(url)
    if (u.host === 'blob.test') {
      this.calls.push(`${init.method} blob`)
      const id = u.pathname.slice(1)
      if (init.method === 'PUT') {
        this.blobs.set(id, new Uint8Array(await (init.body as Blob).arrayBuffer()))
        return new Response(null, { status: 200 })
      }
      const blob = this.blobs.get(id)
      return blob ? new Response(blob as BodyInit) : new Response(null, { status: 404 })
    }
    const route = `${init.method} ${u.pathname.replace('/v1', '')}`
    this.calls.push(route)
    const failure = this.fail?.(route)
    if (failure)
      return new Response(JSON.stringify(failure.body ?? {}), {
        status: failure.status,
        headers: failure.headers,
      })
    const json = (body: unknown, status = 200): Response =>
      new Response(JSON.stringify(body), { status })
    if (route === 'POST /sync/push') {
      const { changes } = JSON.parse(String(init.body)) as {
        changes: { table: string; key: string; deleted?: boolean; data?: unknown }[]
      }
      if (changes.length > 99) return json({ error: { code: 'BAD_REQUEST' } }, 400)
      for (const c of changes) {
        if (!/^[A-Za-z0-9._:@+-]{1,128}$/.test(c.key))
          return json({ error: { code: 'BAD_REQUEST' } }, 400)
        this.head++
        this.items.set(`${c.table}#${c.key}`, {
          seq: this.head,
          table: c.table,
          key: c.key,
          deleted: c.deleted === true,
          data: c.deleted ? undefined : c.data,
        })
      }
      return json({ epoch: this.epoch, head: this.head, accepted: changes.length })
    }
    if (route === 'GET /sync/pull') {
      const since = Number(u.searchParams.get('since'))
      const limit = Number(u.searchParams.get('limit'))
      const all = [...this.items.values()]
        .filter((i) => i.seq > since)
        .sort((a, b) => a.seq - b.seq)
      const page = all.slice(0, limit)
      return json({
        epoch: this.epoch,
        head: this.head,
        changes: page.map((i) => ({
          table: i.table,
          key: i.key,
          seq: i.seq,
          ...(i.deleted ? { deleted: true } : { data: i.data }),
        })),
        nextSeq: page.length ? page[page.length - 1]!.seq : since,
        more: all.length > limit,
      })
    }
    if (route === 'POST /sync/recordings/upload-url') {
      const { attemptId, bytes } = JSON.parse(String(init.body)) as {
        attemptId: string
        bytes: number
      }
      if (bytes < 1 || bytes > 5 << 20) return json({ error: { code: 'BAD_REQUEST' } }, 400)
      if (bytes > this.recordingLimit)
        return json(
          {
            error: {
              code: 'SYNC_QUOTA_EXCEEDED',
              details: { limit: 'sync.recordingBytes', max: this.recordingLimit },
            },
          },
          413,
        )
      this.registered.add(attemptId)
      return json({
        url: `https://blob.test/${attemptId}`,
        headers: { 'content-type': 'audio/wav' },
        expiresAt: 'x',
      })
    }
    if (route === 'POST /sync/recordings/download-url') {
      const { attemptId } = JSON.parse(String(init.body)) as { attemptId: string }
      return this.registered.has(attemptId)
        ? json({ url: `https://blob.test/${attemptId}`, expiresAt: 'x' })
        : json({ error: { code: 'NOT_FOUND' } }, 404)
    }
    if (route === 'GET /sync/status')
      return json({
        epoch: this.epoch,
        head: this.head,
        items: this.items.size,
        bytes: 0,
        recordingBytes: 0,
        limits: { items: 20000, bytes: 20 << 20, recordingBytes: 0 },
      })
    if (route === 'DELETE /sync') {
      this.items.clear()
      this.epoch++
      this.head = 0
      return json({ epoch: this.epoch, head: this.head })
    }
    return json({}, 404)
  }
}

interface Device {
  store: Store
  engine: SyncEngine
  statuses: SyncStatus[]
  timers: { fn: () => void; ms: number }[]
  audioDir: string
  /** The person's switch for recordings. */
  recordings: { on: boolean }
}

function device(cloud: FakeCloud, opts: { tracking?: boolean; skip?: string[] } = {}): Device {
  const store = openStore(':memory:')
  const statuses: SyncStatus[] = []
  const timers: Device['timers'] = []
  const audioDir = mkdtempSync(join(tmpdir(), 'engclaw-audio-'))
  const recordings = { on: false }
  const client = new SyncClient({
    apiBase: 'https://api.test/v1',
    fetch: cloud.fetch,
    token: async () => 'token',
    renew: async () => 'token2',
  })
  if (opts.tracking !== false) store.sync.startTracking('acct', 1)
  const engine = new SyncEngine({
    db: store.db,
    sync: store.sync,
    client,
    recordings: new RecordingSync({
      db: store.db,
      sync: store.sync,
      client,
      audioDir,
      enabled: () => recordings.on,
    }),
    skip: () => new Set(opts.skip ?? []),
    onStatus: (s) => statuses.push(s),
    now: () => 1_000_000,
    setTimer: (fn, ms) => {
      const t = { fn, ms }
      timers.push(t)
      return t
    },
    clearTimer: (t) => {
      const i = timers.indexOf(t as (typeof timers)[number])
      if (i >= 0) timers.splice(i, 1)
    },
  })
  return { store, engine, statuses, timers, audioDir, recordings }
}

const cards = (d: Device) =>
  d.store.db.prepare('SELECT text, due, sync_id FROM card ORDER BY text').all() as {
    text: string
    due: number
    sync_id: string
  }[]

const start = (d: Device) => {
  d.engine.start()
  d.timers.length = 0
}
const sync = (d: Device) => d.engine.syncNow()

describe('sync engine', () => {
  let cloud: FakeCloud
  let a: Device
  let b: Device
  beforeEach(() => {
    cloud = new FakeCloud()
    a = device(cloud)
    b = device(cloud)
    start(a)
    start(b)
  })
  afterEach(() => {
    a.store.db.close()
    b.store.db.close()
  })

  it('a signed-out profile never touches the network', async () => {
    const off = device(cloud, { tracking: false })
    off.store.deck.addCard({ text: 'quiet', kind: 'word', language: 'en' })
    off.engine.start()
    expect(await off.engine.syncNow()).toMatchObject({ state: 'off', pending: 0 })
    expect(cloud.calls).toEqual([])
    off.store.db.close()
  })

  it('moves cards, reviews, sets and progress from one computer to another, without an echo', async () => {
    const { card } = a.store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
    a.store.deck.review(card.id, 'good')
    const set = a.store.deck.createSet({ name: 'Trip' })
    a.store.deck.addToSet([card.id], set.id)
    await sync(a)
    expect(a.store.sync.pendingCount()).toBe(0)

    await sync(b)
    expect(cards(b).map((c) => c.text)).toEqual(['water'])
    expect(cards(b)[0]!.sync_id).toBe(cards(a)[0]!.sync_id)
    expect(b.store.db.prepare('SELECT COUNT(*) n FROM review_log').get()).toEqual({ n: 1 })
    expect(
      b.store.db
        .prepare(
          'SELECT d.name FROM card_set l JOIN deck_set d ON d.id = l.set_id WHERE d.is_default = 0',
        )
        .all(),
    ).toEqual([{ name: 'Trip' }])
    // What arrived is not sent back.
    expect(b.store.sync.pendingCount()).toBe(0)
    const before = cloud.head
    await sync(b)
    expect(cloud.head).toBe(before)
    expect(b.engine.status()).toMatchObject({ state: 'idle', lastSyncedAt: 1_000_000, error: null })
  })

  it('writing: drafts, attempts and the improved version travel, and a delete removes both', async () => {
    const piece = {
      id: 'w1',
      type: 'task2' as const,
      question: 'Why?',
      figure: '',
      draft: 'Because.',
    }
    a.store.writing.save(piece)
    const id = piece.id
    const attempt = a.store.writing.addAttempt(id, 'Because.', {
      criteria: null,
      overall: null,
      corrections: [],
      priorities: [],
      words: 1,
    })!
    await sync(a)
    await sync(b)
    expect(b.store.writing.get(id)).toEqual(a.store.writing.get(id))
    expect(b.store.sync.pendingCount()).toBe(0)

    b.store.writing.setRewrite(attempt.id, 'That is why.')
    await sync(b)
    await sync(a)
    expect(a.store.writing.get(id)!.attempts[0]!.rewrite).toBe('That is why.')

    a.store.writing.remove(id)
    await sync(a)
    await sync(b)
    expect(b.store.writing.get(id)).toBeNull()
    expect(b.store.db.prepare('SELECT COUNT(*) n FROM writing_attempt').get()).toEqual({ n: 0 })
  })

  it('writing: a computer that joins later gets every piece, its attempts after it', async () => {
    const id = 'w2'
    a.store.writing.save({ id, type: 'free', question: '', figure: '', draft: 'Hi' })
    a.store.writing.addAttempt(id, 'Hi', {
      criteria: null,
      overall: null,
      corrections: [],
      priorities: [],
      words: 1,
    })
    await sync(a)
    const late = device(cloud, { tracking: false })
    expect(await late.engine.join('acct', async () => {})).toBeNull()
    await sync(late)
    expect(late.store.writing.get(id)!.attempts).toHaveLength(1)
    late.store.db.close()
  })

  const nothing = { criteria: null, overall: null, corrections: [], priorities: [], words: 1 }

  it('writing: an attempt that arrives a page before its piece is kept', async () => {
    const piece = { id: 'w3', type: 'free' as const, question: '', figure: '', draft: 'Hi' }
    a.store.writing.save(piece)
    a.store.writing.addAttempt('w3', 'Hi', nothing)
    await sync(a)
    // More than one page of other changes, then the piece changes: the cloud now has it last.
    for (let i = 0; i < 200; i++)
      a.store.deck.addCard({ text: `word${i}`, kind: 'word', language: 'en' })
    a.store.writing.save({ ...piece, draft: 'Hi again' })
    await sync(a)
    await sync(b)
    expect(b.store.writing.get('w3')).toMatchObject({ draft: 'Hi again' })
    expect(b.store.writing.get('w3')!.attempts).toHaveLength(1)
  })

  it('writing: joining keeps a draft and an improved version that are newer here', async () => {
    const piece = { id: 'w4', type: 'free' as const, question: '', figure: '', draft: 'Old' }
    a.store.writing.save(piece)
    const attempt = a.store.writing.addAttempt('w4', 'Old', nothing)!
    await sync(a)
    // The same piece on a computer that was signed out while it was worked on.
    const late = device(cloud, { tracking: false })
    await sync(a)
    await new Promise((resolve) => setTimeout(resolve, 5))
    late.store.writing.save({ ...piece, draft: 'Newer' })
    late.store.db
      .prepare(
        `INSERT INTO writing_attempt (id, writing_id, created_at, text, feedback, rewrite)
         VALUES (?, 'w4', ?, 'Old', ?, 'Better')`,
      )
      .run(attempt.id, attempt.createdAt, JSON.stringify(nothing))
    expect(await late.engine.join('acct', async () => {})).toBeNull()
    await sync(late)
    await sync(a)
    for (const d of [a, late]) {
      expect(d.store.writing.get('w4')).toMatchObject({
        draft: 'Newer',
        attempts: [{ rewrite: 'Better' }],
      })
    }
    late.store.db.close()
  })

  for (const tracking of [false, true]) {
    const when = tracking ? 'syncing' : 'joining'
    it(`writing: ${when} after only a check does not take a newer draft away`, async () => {
      const piece = { id: 'w5', type: 'free' as const, question: '', figure: '', draft: 'Old' }
      a.store.writing.save(piece)
      await sync(a)
      const other = device(cloud, { tracking })
      if (tracking) {
        start(other)
        await sync(other)
      } else other.store.writing.save(piece)
      a.store.writing.save({ ...piece, draft: 'New' })
      await sync(a)
      await new Promise((resolve) => setTimeout(resolve, 5))
      other.store.writing.addAttempt('w5', 'Old', nothing)
      if (!tracking) expect(await other.engine.join('acct', async () => {})).toBeNull()
      await sync(other)
      await sync(a)
      for (const d of [a, other]) {
        expect(d.store.writing.get('w5')).toMatchObject({ draft: 'New' })
        expect(d.store.writing.get('w5')!.attempts).toHaveLength(1)
      }
      other.store.db.close()
    })
  }

  it('records: the later accepted change wins on both computers', async () => {
    a.store.deck.addCard({ text: 'tide', kind: 'word', language: 'en' })
    await sync(a)
    await sync(b)
    const id = (d: Device) => cards(d)[0]!.sync_id
    expect(id(a)).toBe(id(b))
    const edit = (d: Device, meaning: string) =>
      d.store.deck.updateCard(d.store.deck.cards()[0]!.id, { meaning })
    edit(a, 'from a')
    edit(b, 'from b')
    await sync(a) // accepted first
    await sync(b) // accepted second, wins
    await sync(a)
    const meaning = (d: Device) => d.store.deck.cards()[0]!.meaning
    expect(meaning(a)).toBe('from b')
    expect(meaning(b)).toBe('from b')
  })

  it('an edit made here and not yet sent is not undone by an older copy coming back', async () => {
    a.store.deck.addCard({ text: 'tide', kind: 'word', language: 'en' })
    await sync(a)
    await sync(b)
    a.store.deck.updateCard(a.store.deck.cards()[0]!.id, { meaning: 'first' })
    await sync(a)
    // b edits, and a pull that carries a's older change arrives before b's push.
    b.store.deck.updateCard(b.store.deck.cards()[0]!.id, { meaning: 'newer on b' })
    await sync(b)
    await sync(a)
    expect(b.store.deck.cards()[0]!.meaning).toBe('newer on b')
    expect(a.store.deck.cards()[0]!.meaning).toBe('newer on b')
  })

  it('logs: every row from both computers ends up on both, once', async () => {
    const ca = a.store.deck.addCard({ text: 'one', kind: 'word', language: 'en' }).card
    const cb = b.store.deck.addCard({ text: 'two', kind: 'word', language: 'en' }).card
    a.store.deck.review(ca.id, 'good')
    b.store.deck.review(cb.id, 'easy')
    await sync(a)
    await sync(b)
    await sync(a)
    await sync(b)
    for (const d of [a, b]) {
      expect(d.store.db.prepare('SELECT COUNT(*) n FROM review_log').get()).toEqual({ n: 2 })
      expect(cards(d).map((c) => c.text)).toEqual(['one', 'two'])
    }
    expect(cloud.head).toBeLessThan(30)
  })

  it('progress: the best of both is kept, and sent back to the one that was behind', async () => {
    const insert = (d: Device, stars: number, attempts: number) =>
      d.store.db
        .prepare(
          `INSERT INTO game_progress (chapter_order, stars, avg_score, best_score, attempts, first_passed_at, last_passed_at)
           VALUES (1, ?, 70, 80, ?, 100, 200)`,
        )
        .run(stars, attempts)
    insert(a, 2, 5)
    insert(b, 3, 2)
    await sync(a)
    await sync(b)
    await sync(a)
    const read = (d: Device) =>
      d.store.db.prepare('SELECT stars, attempts FROM game_progress').get()
    expect(read(a)).toEqual({ stars: 3, attempts: 5 })
    expect(read(b)).toEqual({ stars: 3, attempts: 5 })
  })

  it('deletes: a removal reaches the other computer, and a later edit brings the card back', async () => {
    a.store.deck.addCard({ text: 'gone', kind: 'word', language: 'en' })
    a.store.deck.addCard({ text: 'kept', kind: 'word', language: 'en' })
    await sync(a)
    await sync(b)
    a.store.deck.deleteCard(a.store.deck.cards().find((c) => c.text === 'gone')!.id)
    await sync(a)
    await sync(b)
    expect(cards(b).map((c) => c.text)).toEqual(['kept'])

    // b edits the card a deleted, after the delete reached it: the edit is the later word.
    b.store.deck.addCard({ text: 'gone', kind: 'word', language: 'en' })
    await sync(b)
    await sync(a)
    expect(cards(a).map((c) => c.text)).toEqual(['gone', 'kept'])
  })

  it('settings: only the preferences that follow a person are taken from the cloud', async () => {
    const key = wireKey('llmSource')
    cloud.items.set(`settings#${key}`, {
      seq: ++cloud.head,
      table: 'settings',
      key,
      deleted: false,
      data: { key: 'llmSource', value: '"custom"' },
    })
    cloud.items.set('settings#theme', {
      seq: ++cloud.head,
      table: 'settings',
      key: 'theme',
      deleted: false,
      data: { key: 'theme', value: '"dark"' },
    })
    await sync(a)
    const get = (k: string) => a.store.db.prepare('SELECT value FROM settings WHERE key = ?').get(k)
    expect(get('theme')).toEqual({ value: '"dark"' })
    expect(get('llmSource')).toBeUndefined()
  })

  it('names a card whose text the server cannot hold as a key by its hash', async () => {
    const text = 'a very long phrase, with commas and spaces and more '.repeat(5)
    a.store.deck.addCard({ text, kind: 'phrase', language: 'en' })
    await sync(a) // the fake server refuses a key outside [A-Za-z0-9._:@+-]{1,128}
    expect(a.engine.status().error).toBeNull()
    await sync(b)
    expect(cards(b).map((c) => c.text)).toEqual([text.trim()])
    // ...and a delete finds it again by the same hash.
    a.store.deck.deleteCard(a.store.deck.cards().find((c) => c.text === text.trim())!.id)
    await sync(a)
    await sync(b)
    expect(cards(b)).toEqual([])
  })

  it('pushes in batches the server accepts', async () => {
    for (let i = 0; i < 250; i++)
      a.store.deck.addCard({ text: `w${i}`, kind: 'word', language: 'en' })
    await sync(a)
    expect(cloud.calls.filter((c) => c === 'POST /sync/push').length).toBeGreaterThanOrEqual(3)
    await sync(b)
    expect(cards(b)).toHaveLength(250)
  })

  it('resumes after being stopped half way: nothing lost, nothing sent twice that matters', async () => {
    for (let i = 0; i < 250; i++)
      a.store.deck.addCard({ text: `w${i}`, kind: 'word', language: 'en' })
    const before = a.store.sync.pendingCount()
    let pushes = 0
    cloud.fail = (call) => (call === 'POST /sync/push' && ++pushes === 2 ? { status: 500 } : null)
    await sync(a)
    // The first batch is in, the second failed: the rest is still pending, and a retry is scheduled.
    expect(a.engine.status().error).toBe('BUSY')
    expect(a.store.sync.pendingCount()).toBeGreaterThan(0)
    expect(a.store.sync.pendingCount()).toBeLessThan(before)
    expect(a.timers.length).toBe(1)
    cloud.fail = null
    // A new process: a fresh engine on the same database continues.
    const again = new SyncEngine({
      db: a.store.db,
      sync: a.store.sync,
      client: new SyncClient({
        apiBase: 'https://api.test/v1',
        fetch: cloud.fetch,
        token: async () => 't',
        renew: async () => 't',
      }),
      setTimer: () => 0,
      clearTimer: () => undefined,
    })
    again.start()
    await again.syncNow()
    expect(a.store.sync.pendingCount()).toBe(0)
    await sync(b)
    expect(cards(b)).toHaveLength(250)
  })

  it('resumes a pull from the stored position, page by page', async () => {
    for (let i = 0; i < 450; i++)
      a.store.deck.addCard({ text: `w${i}`, kind: 'word', language: 'en' })
    await sync(a)
    let pulls = 0
    cloud.fail = (call) => (call === 'GET /sync/pull' && ++pulls === 2 ? { status: 503 } : null)
    await sync(b)
    expect(b.engine.status().error).toBe('BUSY')
    const half = cards(b).length
    expect(half).toBeGreaterThan(0)
    expect(half).toBeLessThan(450)
    expect(b.store.sync.state().pulledSeq).toBeGreaterThan(0)
    cloud.fail = null
    await sync(b)
    expect(cards(b)).toHaveLength(450)
    expect(b.engine.status().error).toBeNull()
  })

  it('goes offline, keeps the changes, and catches up with a growing wait', async () => {
    a.store.deck.addCard({ text: 'later', kind: 'word', language: 'en' })
    cloud.fail = () => ({ status: 503, headers: { 'retry-after': '2' } })
    await sync(a)
    expect(a.engine.status()).toMatchObject({ state: 'error', error: 'BUSY' })
    expect(a.timers.map((t) => t.ms)).toEqual([5000])
    await sync(a)
    expect(a.timers.map((t) => t.ms)).toEqual([10_000])
    cloud.fail = null
    await sync(a)
    expect(a.engine.status()).toMatchObject({ state: 'idle', error: null, pending: 0 })
    expect(a.timers).toEqual([])
    await sync(b)
    expect(cards(b).map((c) => c.text)).toEqual(['later'])
  })

  it('reports a network failure as offline', async () => {
    a.store.deck.addCard({ text: 'x', kind: 'word', language: 'en' })
    const dead = new SyncEngine({
      db: a.store.db,
      sync: a.store.sync,
      client: new SyncClient({
        apiBase: 'https://api.test/v1',
        fetch: () => Promise.reject(new Error('offline')),
        token: async () => 't',
        renew: async () => 't',
      }),
      setTimer: () => 0,
      clearTimer: () => undefined,
    })
    dead.start()
    expect(await dead.syncNow()).toMatchObject({ state: 'offline', error: 'NETWORK' })
    expect(a.store.sync.pendingCount()).toBeGreaterThan(0)
  })

  it('stops for a refused sign-in or a full plan, and says which', async () => {
    a.store.deck.addCard({ text: 'x', kind: 'word', language: 'en' })
    cloud.fail = () => ({ status: 401 })
    await sync(a)
    expect(a.engine.status()).toMatchObject({ state: 'error', error: 'AUTH' })
    expect(a.timers).toEqual([])
    cloud.fail = () => ({
      status: 413,
      body: {
        error: { code: 'SYNC_QUOTA_EXCEEDED', details: { limit: 'sync.items', max: 20000 } },
      },
    })
    await sync(a)
    expect(a.engine.status()).toMatchObject({
      error: 'QUOTA',
      quota: { limit: 'sync.items', max: 20000 },
    })
    expect(a.timers).toEqual([])
    // Nothing is lost: the changes wait.
    expect(a.store.sync.pendingCount()).toBeGreaterThan(0)
  })

  it('starts over when the cloud copy was erased: this computer sends everything again', async () => {
    a.store.deck.addCard({ text: 'mine', kind: 'word', language: 'en' })
    await sync(a)
    await sync(b)
    cloud.items.clear()
    cloud.epoch = 2
    cloud.head = 0
    await sync(b)
    expect(cloud.items.size).toBeGreaterThan(0)
    await sync(a)
    expect(cards(a).map((c) => c.text)).toEqual(['mine'])
    expect(b.store.sync.state().epoch).toBe(2)
  })

  it('changes made here wait out a burst, and one request while a run goes makes one more run', async () => {
    a.engine.changed()
    a.engine.changed()
    expect(a.timers).toHaveLength(1)
    expect(a.timers[0]!.ms).toBe(5000)
  })

  it('a change does not hurry a retry, nor try again what waits for the person', async () => {
    cloud.fail = () => ({ status: 503 })
    await sync(a)
    a.engine.changed()
    a.engine.refresh()
    expect(a.timers.map((t) => t.ms)).toEqual([5000])
    cloud.fail = () => ({ status: 401 })
    await sync(b)
    b.engine.changed()
    expect(b.timers).toEqual([])
    // The periodic look still tries, so what was settled elsewhere is picked up.
    b.engine.refresh()
    expect(b.timers).toHaveLength(1)
  })

  it('does not pull again just to fetch what it sent', async () => {
    a.store.deck.addCard({ text: 'x', kind: 'word', language: 'en' })
    await sync(a)
    expect(cloud.calls.filter((c) => c === 'GET /sync/pull')).toHaveLength(1)
    expect(a.store.sync.pendingCount()).toBe(0)
  })

  it('stop() ends it: nothing is sent after sign-out', async () => {
    a.store.deck.addCard({ text: 'x', kind: 'word', language: 'en' })
    a.engine.stop()
    a.store.sync.stopTracking()
    const calls = cloud.calls.length
    expect(await a.engine.syncNow()).toMatchObject({ state: 'off' })
    expect(cloud.calls.length).toBe(calls)
  })
})

describe('synced settings', () => {
  it('are the settings the database triggers journal, no more and no fewer', () => {
    const store = openStore(':memory:')
    store.sync.startTracking('acct', 1)
    const keys = [...SYNCED_SETTINGS, 'onboarding', 'llmSource', 'checkForUpdates']
    for (const k of keys)
      store.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(k, '1')
    const journaled = store.sync
      .pending(100)
      .filter((e) => e.table === 'settings')
      .map((e) => e.key)
      .sort()
    expect(journaled).toEqual([...SYNCED_SETTINGS].sort())
    store.db.close()
  })
})

describe('joining an account that already has data (first sync)', () => {
  let cloud: FakeCloud
  let a: Device
  let b: Device
  let backups: number
  const backup = async (): Promise<void> => void backups++

  const join = async (d: Device) => {
    const res = await d.engine.join('acct', backup)
    expect(res).toBeNull()
    await d.engine.syncNow()
  }
  const addCard = (
    d: Device,
    text: string,
    repetitions = 0,
    lastReviewedAt: number | null = null,
  ) => {
    d.store.deck.addCard({ text, kind: 'word', language: 'en' })
    d.store.db
      .prepare('UPDATE card SET repetitions = ?, last_reviewed_at = ?, meaning = ? WHERE text = ?')
      .run(repetitions, lastReviewedAt, `${text} on ${d === a ? 'a' : 'b'}`, text)
  }
  const progress = (d: Device, stars: number) =>
    d.store.db
      .prepare(
        `INSERT INTO game_progress (chapter_order, stars, avg_score, best_score, attempts, first_passed_at, last_passed_at)
         VALUES (1, ?, 70, 80, 2, 100, 200)`,
      )
      .run(stars)
  const sets = (d: Device) =>
    d.store.db
      .prepare(
        `SELECT s.name, group_concat(c.text) AS cards FROM deck_set s
         LEFT JOIN card_set l ON l.set_id = s.id LEFT JOIN card c ON c.id = l.card_id
         WHERE s.is_default = 0 GROUP BY s.id`,
      )
      .all() as { name: string; cards: string | null }[]
  const meaning = (d: Device, text: string) =>
    (d.store.db.prepare('SELECT meaning FROM card WHERE text = ?').get(text) as { meaning: string })
      .meaning

  beforeEach(() => {
    cloud = new FakeCloud()
    backups = 0
    a = device(cloud, { tracking: false })
    b = device(cloud, { tracking: false })
    addCard(a, 'water', 3, 5000)
    addCard(a, 'fire')
    addCard(b, 'water', 1, 4000)
    addCard(b, 'earth')
    const sa = a.store.deck.createSet({ name: 'Trip' })
    a.store.deck.addToSet([a.store.deck.cards().find((c) => c.text === 'water')!.id], sa.id)
    const sb = b.store.deck.createSet({ name: 'Trip' })
    b.store.deck.addToSet([b.store.deck.cards().find((c) => c.text === 'earth')!.id], sb.id)
    progress(a, 2)
    progress(b, 3)
  })
  afterEach(() => {
    a.store.db.close()
    b.store.db.close()
  })

  it('combines two computers that both have data: nothing lost, the better copy kept, one set', async () => {
    await join(a)
    await join(b)
    await sync(a)
    expect(backups).toBe(2)
    for (const d of [a, b]) {
      expect(cards(d).map((c) => c.text)).toEqual(['earth', 'fire', 'water'])
      // The card reviewed more is the one kept, on both.
      expect(meaning(d, 'water')).toBe('water on a')
      expect(
        d.store.db.prepare('SELECT repetitions FROM card WHERE text = ?').get('water'),
      ).toEqual({
        repetitions: 3,
      })
      expect(sets(d)).toHaveLength(1)
      expect(sets(d)[0]!.name).toBe('Trip')
      expect(sets(d)[0]!.cards!.split(',').sort()).toEqual(['earth', 'water'])
      expect(d.store.db.prepare('SELECT stars FROM game_progress').get()).toEqual({ stars: 3 })
      expect(d.store.sync.state().merging).toBe(false)
      expect(d.store.sync.pendingCount()).toBe(0)
    }
  })

  it("keeps this computer's card when it was reviewed more, and sends it up", async () => {
    await join(a)
    b.store.db
      .prepare("UPDATE card SET repetitions = 9, meaning = 'best' WHERE text = 'water'")
      .run()
    await join(b)
    await sync(a)
    expect(meaning(b, 'water')).toBe('best')
    expect(meaning(a, 'water')).toBe('best')
  })

  it('never deletes on this computer because the cloud has a delete', async () => {
    await join(a)
    a.store.sync.startTracking('acct', 1)
    // The account once had "earth" and removed it.
    cloud.items.set('card#word:en:earth', {
      seq: ++cloud.head,
      table: 'card',
      key: 'word:en:earth',
      deleted: true,
    })
    await join(b)
    expect(cards(b).map((c) => c.text)).toContain('earth')
    await sync(a)
    expect(cards(a).map((c) => c.text)).toContain('earth')
  })

  it('backs up first, and not at all when this computer is empty', async () => {
    const empty = device(cloud, { tracking: false })
    await join(a)
    expect(backups).toBe(1)
    await join(empty)
    expect(backups).toBe(1)
    await sync(empty)
    expect(cards(empty).map((c) => c.text)).toEqual(['fire', 'water'])
    empty.store.db.close()
  })

  it('continues where it stopped when the first pull is interrupted', async () => {
    for (let i = 0; i < 450; i++) addCard(a, `w${i}`)
    await join(a)
    let pulls = 0
    cloud.fail = (call) => (call === 'GET /sync/pull' && ++pulls === 2 ? { status: 503 } : null)
    expect(await b.engine.join('acct', backup)).toBeNull()
    await b.engine.syncNow()
    expect(b.store.sync.state().merging).toBe(true)
    // Joining again meanwhile takes no further backup and does not start the first sync over.
    const taken = backups
    const { pulledSeq } = b.store.sync.state()
    expect(pulledSeq).toBeGreaterThan(0)
    expect(await b.engine.join('acct', backup)).toBeNull()
    expect(backups).toBe(taken)
    expect(b.store.sync.state().pulledSeq).toBe(pulledSeq)
    cloud.fail = null
    await b.engine.syncNow()
    expect(b.store.sync.state().merging).toBe(false)
    expect(cards(b)).toHaveLength(453)
    expect(sets(b)).toHaveLength(1)
  })

  it('fails without changing anything when the cloud cannot be reached', async () => {
    cloud.fail = () => ({ status: 503 })
    expect(await b.engine.join('acct', backup)).toMatchObject({ code: 'BUSY' })
    expect(b.store.sync.state().tracking).toBe(false)
    expect(backups).toBe(0)
  })
})

describe('recordings', () => {
  let cloud: FakeCloud
  let a: Device
  let b: Device
  beforeEach(() => {
    cloud = new FakeCloud()
    a = device(cloud)
    b = device(cloud)
    start(a)
    start(b)
  })
  afterEach(() => {
    a.store.db.close()
    b.store.db.close()
  })

  const wav = (n: number): Uint8Array => Uint8Array.from({ length: n }, (_, i) => i % 251)
  /** A practice attempt with a recording on this computer. */
  const attempt = (d: Device, id: string, bytes = 1000): Uint8Array => {
    const data = wav(bytes)
    d.store.db
      .prepare(
        `INSERT INTO attempts (id, created_at, mode, text, language, score, errors, has_audio)
         VALUES (?, 1000, 'sentence', 'Hello there', 'en', 80, '[]', 1)`,
      )
      .run(id)
    writeFileSync(join(d.audioDir, `${id}.wav`), data)
    return data
  }
  const hasAudio = (d: Device, id: string) =>
    (
      d.store.db.prepare('SELECT has_audio FROM attempts WHERE id = ?').get(id) as {
        has_audio: number
      }
    ).has_audio
  const blobCalls = () => cloud.calls.filter((c) => c.endsWith('blob')).length

  it('sends nothing while the switch is off', async () => {
    attempt(a, 'one')
    await sync(a)
    expect(cloud.calls.some((c) => c.includes('recordings') || c.endsWith('blob'))).toBe(false)
    expect(cloud.items.size).toBeGreaterThan(0) // the row itself still syncs
  })

  it("uploads this computer's recording once and downloads it on another", async () => {
    a.recordings.on = true
    b.recordings.on = true
    const data = attempt(a, 'one')
    await sync(a)
    expect(cloud.blobs.get('one')).toEqual(data)
    const uploads = blobCalls()
    await sync(a)
    expect(blobCalls()).toBe(uploads) // not again

    await sync(b)
    expect(hasAudio(b, 'one')).toBe(1)
    expect(new Uint8Array(readFileSync(join(b.audioDir, 'one.wav')))).toEqual(data)
    expect(b.store.sync.pendingCount()).toBe(0) // the flag is this computer's own
    // It does not go up again from b, and a's row is unchanged.
    await sync(b)
    expect(cloud.calls.filter((c) => c === 'PUT blob')).toHaveLength(1)
  })

  it('keeps a recording over 5 MB, or missing, on this computer and does not ask again', async () => {
    a.recordings.on = true
    attempt(a, 'big', (5 << 20) + 1)
    a.store.db
      .prepare(
        `INSERT INTO attempts (id, created_at, mode, text, language, score, errors, has_audio)
         VALUES ('lost', 1000, 'sentence', 'Hello', 'en', 80, '[]', 1)`,
      )
      .run()
    await sync(a)
    expect(cloud.blobs.size).toBe(0)
    const asked = cloud.calls.filter((c) => c.includes('upload-url')).length
    await sync(a)
    expect(cloud.calls.filter((c) => c.includes('upload-url')).length).toBe(asked)
    expect(asked).toBe(0)
  })

  it('a full plan stops the recordings and says so, and the rows still sync', async () => {
    a.recordings.on = true
    cloud.recordingLimit = 10
    a.store.deck.addCard({ text: 'kept', kind: 'word', language: 'en' })
    attempt(a, 'one')
    await sync(a)
    expect(a.engine.status()).toMatchObject({
      error: 'QUOTA',
      quota: { limit: 'sync.recordingBytes', max: 10 },
    })
    expect(cloud.items.has('card#word:en:kept')).toBe(true)
    expect(a.timers).toEqual([])
    // Room again, and the person syncs: it goes up.
    cloud.recordingLimit = 100 << 20
    await sync(a)
    expect(cloud.blobs.has('one')).toBe(true)
    expect(a.engine.status().error).toBeNull()
  })

  it('tries again when the other computer has not uploaded yet, and when the switch comes on later', async () => {
    b.recordings.on = false
    const data = attempt(a, 'one')
    await sync(a) // switch off on a: the row is in the cloud, the audio is not
    await sync(b) // b has the row and no audio, and its switch is off
    expect(hasAudio(b, 'one')).toBe(0)

    b.recordings.on = true
    await sync(b) // switch on, but a has not uploaded: nothing to get yet, and no error
    expect(hasAudio(b, 'one')).toBe(0)
    expect(b.engine.status().error).toBeNull()

    a.recordings.on = true
    await sync(a)
    await sync(b)
    expect(hasAudio(b, 'one')).toBe(1)
    expect(new Uint8Array(readFileSync(join(b.audioDir, 'one.wav')))).toEqual(data)
  })
})

describe('review findings', () => {
  let cloud: FakeCloud
  let a: Device
  let b: Device
  beforeEach(() => {
    cloud = new FakeCloud()
    a = device(cloud)
    b = device(cloud)
    start(a)
    start(b)
  })
  afterEach(() => {
    a.store.db.close()
    b.store.db.close()
  })

  it('keeps set-game progress of a card whose key has to be hashed, on every computer', async () => {
    const card = a.store.deck.addCard({ text: 'hello world', kind: 'phrase', language: 'en' }).card
    const set = a.store.deck.createSet({ name: 'Trip' })
    a.store.deck.addToSet([card.id], set.id)
    a.store.db
      .prepare(
        `INSERT INTO set_game_progress (set_id, card_id, stars, avg_score, best_score, attempts, first_passed_at, last_passed_at, sync_id)
         VALUES (?, ?, 2, 70, 80, 3, 100, 200, (SELECT sync_id FROM deck_set WHERE id = ?) || ':' || (SELECT sync_id FROM card WHERE id = ?))`,
      )
      .run(set.id, card.id, set.id, card.id)
    await sync(a)
    await sync(b)
    await sync(a)
    await sync(b)
    for (const d of [a, b])
      expect(d.store.db.prepare('SELECT stars, attempts FROM set_game_progress').all()).toEqual([
        { stars: 2, attempts: 3 },
      ])
  })

  it('a rename onto a word this computer already holds merges the two cards instead of wedging', async () => {
    a.store.deck.addCard({ text: 'x', kind: 'word', language: 'en' })
    await sync(a)
    await sync(b)
    b.store.deck.addCard({ text: 'y', kind: 'word', language: 'en' })
    const set = b.store.deck.createSet({ name: 'Mine' })
    b.store.deck.addToSet([b.store.deck.cards().find((c) => c.text === 'y')!.id], set.id)
    a.store.deck.updateCard(a.store.deck.cards()[0]!.id, { text: 'y' })
    await sync(a)
    await sync(b)
    await sync(a)
    await sync(b)
    expect(b.engine.status().error).toBeNull()
    for (const d of [a, b]) expect(cards(d).map((c) => c.text)).toEqual(['y'])
    // The set of the card that was folded away still holds the word.
    expect(
      b.store.db
        .prepare(
          'SELECT c.text FROM card_set l JOIN card c ON c.id = l.card_id JOIN deck_set s ON s.id = l.set_id WHERE s.name = ?',
        )
        .all('Mine'),
    ).toEqual([{ text: 'y' }])
  })

  it('a change that cannot be applied is an error with a retry, not a run that never ends', async () => {
    const broken = new SyncEngine({
      db: a.store.db,
      sync: a.store.sync,
      client: {
        status: async () => ({ ok: false, code: 'NETWORK' }),
        push: async () => ({ ok: true, value: { epoch: 1, head: 0, accepted: 0 } }),
        pull: async () => {
          throw new Error('constraint')
        },
      } as unknown as SyncClient,
      setTimer: (fn, ms) => a.timers.push({ fn, ms }),
      clearTimer: () => undefined,
    })
    broken.start()
    expect(await broken.syncNow()).toMatchObject({ state: 'error', error: 'FAILED' })
    expect(a.timers.length).toBeGreaterThan(0)
  })

  it('a renewal that failed on the network is offline, not a refused sign-in', async () => {
    a.store.deck.addCard({ text: 'x', kind: 'word', language: 'en' })
    const eng = new SyncEngine({
      db: a.store.db,
      sync: a.store.sync,
      client: new SyncClient({
        apiBase: 'https://api.test/v1',
        fetch: cloud.fetch,
        token: async () => {
          throw new Error('network')
        },
        renew: async () => null,
      }),
      setTimer: () => 0,
      clearTimer: () => undefined,
    })
    eng.start()
    expect(await eng.syncNow()).toMatchObject({ state: 'offline', error: 'NETWORK' })
  })

  it('joining again after a completed join only syncs: nothing deleted since comes back', async () => {
    const empty = device(cloud, { tracking: false })
    empty.store.deck.addCard({ text: 'old', kind: 'word', language: 'en' })
    expect(await empty.engine.join('acct', async () => undefined)).toBeNull()
    await empty.engine.syncNow()
    expect(empty.store.sync.state().merging).toBe(false)
    empty.store.deck.deleteCard(empty.store.deck.cards()[0]!.id)
    await empty.engine.syncNow()
    expect(await empty.engine.join('acct', async () => undefined)).toBeNull()
    await empty.engine.syncNow()
    expect(cards(empty)).toEqual([])
    empty.store.db.close()
  })

  it('first sync: a card that differs only in case is one card, and nothing authored is lost', async () => {
    const x = device(cloud, { tracking: false })
    const y = device(cloud, { tracking: false })
    x.store.deck.addCard({ text: 'Water', kind: 'word', language: 'en' })
    x.store.db.prepare('UPDATE card SET repetitions = 5, meaning = NULL').run()
    y.store.deck.addCard({ text: 'water', kind: 'word', language: 'en' })
    y.store.db
      .prepare("UPDATE card SET repetitions = 0, meaning = 'my own note', note = 'mine'")
      .run()
    await x.engine.join('acct', async () => undefined)
    await x.engine.syncNow()
    await y.engine.join('acct', async () => undefined)
    await y.engine.syncNow()
    await x.engine.syncNow()
    for (const d of [x, y]) {
      const rows = d.store.db.prepare('SELECT repetitions, meaning, note FROM card').all()
      expect(rows).toEqual([{ repetitions: 5, meaning: 'my own note', note: 'mine' }])
    }
    x.store.db.close()
    y.store.db.close()
  })

  it('a recording the origin skipped does not starve the ones that can be downloaded', async () => {
    b.recordings.on = true
    // 25 attempts whose rows say they have audio that was never uploaded, then one that was.
    for (let i = 0; i < 25; i++) {
      const id = `ghost${String(i).padStart(2, '0')}`
      cloud.items.set(`attempts#${id}`, {
        seq: ++cloud.head,
        table: 'attempts',
        key: id,
        deleted: false,
        data: {
          key: id,
          created_at: 1,
          mode: 'sentence',
          text: 't',
          language: 'en',
          score: 1,
          errors: '[]',
          has_audio: 1,
        },
      })
    }
    cloud.items.set('attempts#real', {
      seq: ++cloud.head,
      table: 'attempts',
      key: 'real',
      deleted: false,
      data: {
        key: 'real',
        created_at: 1,
        mode: 'sentence',
        text: 't',
        language: 'en',
        score: 1,
        errors: '[]',
        has_audio: 1,
      },
    })
    cloud.registered.add('real')
    cloud.blobs.set('real', Uint8Array.from([1, 2, 3]))
    await sync(b)
    await sync(b)
    expect(
      (
        b.store.db.prepare("SELECT has_audio FROM attempts WHERE id = 'real'").get() as {
          has_audio: number
        }
      ).has_audio,
    ).toBe(1)
  })

  it('a computer that has not downloaded a recording yet does not tell the cloud there is none', async () => {
    a.recordings.on = true
    attempt2(a, 'one')
    await sync(a)
    b.recordings.on = false
    await sync(b) // the row arrives, the audio does not
    expect(cloud.items.get('attempts#one')?.data).toMatchObject({ has_audio: 1 })
    // b signs out and joins again: everything it holds is sent, and the row must still say there is audio.
    b.store.sync.stopTracking()
    expect(await b.engine.join('acct', async () => undefined)).toBeNull()
    await sync(b)
    expect(cloud.items.get('attempts#one')?.data).toMatchObject({ has_audio: 1 })
  })
})

const attempt2 = (d: Device, id: string): void => {
  d.store.db
    .prepare(
      `INSERT INTO attempts (id, created_at, mode, text, language, score, errors, has_audio)
       VALUES (?, 1000, 'sentence', 'Hello there', 'en', 80, '[]', 1)`,
    )
    .run(id)
  writeFileSync(join(d.audioDir, `${id}.wav`), Uint8Array.from([1, 2, 3, 4]))
}
