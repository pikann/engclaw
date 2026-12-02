import { describe, expect, it } from 'vitest'
import type { ModelStatus } from '@engclaw/ipc-contract'
import { modelsView } from './models-view'

const model = (id: string, over: Partial<ModelStatus> = {}): ModelStatus => ({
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
  ...over,
})
const disk = (freeBytes = 10_000, writable = true) => ({ dir: '/models', writable, freeBytes })
const idle: Parameters<typeof modelsView>[2] = {
  run: 'idle',
  queue: [],
  progress: {},
  error: null,
  removing: false,
}
const view = (models: ModelStatus[]) => modelsView(models, disk(), idle, true, 0)

describe('modelsView', () => {
  it('is checking until both the models and the disk are known', () => {
    expect(modelsView(null, disk(), idle, true).rows).toBeNull()
    expect(modelsView([model('a')], null, idle, true).rows).toBeNull()
  })

  it('marks each model and totals what is left', () => {
    const v = view([
      model('a', { state: 'ready' }),
      model('b', { updateAvailable: true, replacesInstalled: true, freedBytes: 900 }),
      model('c', { updateAvailable: true, freedBytes: 100 }),
      model('d'),
    ])
    expect(v.rows!.map((r) => r.status)).toEqual(['installed', 'replace', 'update', 'new'])
    expect(v).toMatchObject({ phase: 'idle', update: true, downloadBytes: 300, freedBytes: 1000 })
  })

  it('is ready when nothing is missing', () => {
    expect(view([model('a', { state: 'ready' })]).phase).toBe('ready')
  })

  it('names the reason a download cannot start', () => {
    const old = [model('a', { freedBytes: 500 })]
    const problem = (free: number, models = [model('a')], writable = true) =>
      modelsView(models, disk(free, writable), idle, true, 0).problem?.kind
    expect(problem(10)).toBe('lowDisk')
    expect(problem(10, old)).toBe('lowDiskUpdate')
    expect(problem(10_000, old, false)).toBe('unwritable')
    expect(problem(10_000)).toBeUndefined()
  })

  it('shows the shared run, and why it failed', () => {
    const a = model('a')
    const run = {
      ...idle,
      run: 'failed' as const,
      queue: [a],
      error: 'NETWORK' as const,
      progress: { a: { id: 'a', phase: 'error' as const, receivedBytes: 40, totalBytes: 100 } },
    }
    expect(modelsView([a], disk(), run, false)).toMatchObject({
      phase: 'failed',
      problem: { kind: 'offline' },
      progress: { percent: 40 },
    })
    expect(modelsView([a], disk(), run, true).problem).toEqual({ kind: 'error', code: 'NETWORK' })
  })

  it('ignores a run of the other learning language', () => {
    const run = { ...idle, run: 'downloading' as const, queue: [model('asr-zh')] }
    expect(modelsView([model('a')], disk(), run, true)).toMatchObject({
      phase: 'idle',
      progress: null,
    })
  })

  it('follows a download started from Settings', () => {
    expect(view([model('a', { state: 'downloading' })]).phase).toBe('downloading')
  })
})
