import { describe, expect, it } from 'vitest'
import type { ModelOpResult, ModelProgress, ModelStatus } from '@engclaw/ipc-contract'
import { createModelQueue } from './model-queue'

const model = (id: string): ModelStatus => ({
  id,
  name: id,
  license: 'MIT',
  revision: 'r1',
  sizeBytes: 100,
  state: 'not-installed',
  installedRevision: null,
  updateAvailable: false,
  replacesInstalled: false,
  freedBytes: 0,
  path: null,
})

/** A models API whose downloads end when the test says so. */
function fake() {
  const pending = new Map<string, (r: ModelOpResult) => void>()
  const calls: string[] = []
  const ready = new Set<string>()
  let progress: (e: ModelProgress) => void = () => undefined
  const finish = async (id: string, result: ModelOpResult = { ok: true }) => {
    if (result.ok) ready.add(id)
    pending.get(id)!(result)
    pending.delete(id)
    await new Promise((r) => setTimeout(r, 0))
  }
  const queue = createModelQueue({
    list: async () =>
      ['a', 'b', 'c'].map((id) => ({
        ...model(id),
        state: ready.has(id) ? 'ready' : 'not-installed',
      })),
    download: ({ id }) => {
      calls.push(`download ${id}`)
      return new Promise((resolve) => pending.set(id, resolve))
    },
    cancel: async ({ id }) => {
      calls.push(`cancel ${id}`)
      pending.get(id)?.({ ok: false, code: 'CANCELLED', message: '' })
      pending.delete(id)
      return null
    },
    discard: async ({ id }) => {
      calls.push(`discard ${id}`)
      return { ok: true }
    },
    removeOld: async ({ ids }) => {
      calls.push(`removeOld ${ids.join(',')}`)
      return { ok: true }
    },
    onProgress: (cb) => {
      progress = cb
      return () => undefined
    },
  })
  return { queue, calls, finish, emit: (e: ModelProgress) => progress(e) }
}

const a = model('a')
const b = model('b')
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('model queue', () => {
  it('downloads one model after another and counts the finished run', async () => {
    const f = fake()
    void f.queue.start([a, b])
    expect(f.queue.getState().run).toBe('downloading')
    expect(f.calls).toEqual(['download a'])
    f.emit({ id: 'a', phase: 'downloading', receivedBytes: 40, totalBytes: 100 })
    expect(f.queue.getState().progress['a']?.receivedBytes).toBe(40)
    await f.finish('a')
    await f.finish('b')
    expect(f.queue.getState()).toMatchObject({ run: 'idle', finished: 1 })
    expect(f.calls).toEqual(['download a', 'download b'])
  })

  it('adds to a run in progress instead of starting a second one', async () => {
    const f = fake()
    void f.queue.start([a])
    void f.queue.start([a, b])
    expect(f.queue.getState().queue.map((m) => m.id)).toEqual(['a', 'b'])
    expect(f.calls).toEqual(['download a'])
    await f.finish('a')
    await f.finish('b')
    expect(f.queue.getState().finished).toBe(1)
  })

  it('pauses, keeping partial files, and resumes', async () => {
    const f = fake()
    void f.queue.start([a])
    f.queue.pause()
    await tick()
    expect(f.queue.getState().run).toBe('paused')
    expect(f.calls).toEqual(['download a', 'cancel a'])
    void f.queue.resume()
    await f.finish('a')
    expect(f.queue.getState()).toMatchObject({ run: 'idle', finished: 1 })
  })

  it('does not start the next model when paused just as one finishes', async () => {
    const f = fake()
    void f.queue.start([a, b])
    const done = f.finish('a')
    f.queue.pause()
    await done
    expect(f.queue.getState().run).toBe('paused')
    expect(f.calls).not.toContain('download b')
  })

  it('cancels, deleting only the partial files of models not installed', async () => {
    const f = fake()
    void f.queue.start([a, b])
    await f.finish('a')
    await f.queue.cancel()
    expect(f.calls.filter((c) => c.startsWith('discard'))).toEqual(['discard b'])
    expect(f.queue.getState()).toMatchObject({ run: 'idle', queue: [], finished: 0 })
  })

  it('cancels a paused run', async () => {
    const f = fake()
    void f.queue.start([a])
    f.queue.pause()
    await tick()
    await f.queue.cancel()
    expect(f.calls).toContain('discard a')
    expect(f.queue.getState().run).toBe('idle')
  })

  it('keeps a failed run so that it can be retried', async () => {
    const f = fake()
    void f.queue.start([a])
    await f.finish('a', { ok: false, code: 'NETWORK', message: 'x' })
    expect(f.queue.getState()).toMatchObject({ run: 'failed', error: 'NETWORK' })
    void f.queue.resume()
    await f.finish('a')
    expect(f.queue.getState()).toMatchObject({ run: 'idle', error: null, finished: 1 })
  })

  it('removes old files and then downloads, only when asked', async () => {
    const f = fake()
    void f.queue.removeOldAndStart([a])
    await tick()
    expect(f.calls).toEqual(['removeOld a', 'download a'])
  })

  it('does not count a run as finished when another screen was downloading a model', async () => {
    const f = fake()
    void f.queue.start([a, b])
    await f.finish('a')
    await f.finish('b', { ok: false, code: 'BUSY', message: 'x' })
    expect(f.queue.getState()).toMatchObject({ run: 'idle', finished: 0 })
  })

  it('stays a cancel when paused while the cancel is still settling', async () => {
    const f = fake()
    void f.queue.start([a])
    const cancelled = f.queue.cancel()
    f.queue.pause()
    await cancelled
    expect(f.calls).toContain('discard a')
    expect(f.queue.getState().run).toBe('idle')
  })
})
