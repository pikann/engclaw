import { describe, expect, it } from 'vitest'
import {
  aggregateProgress,
  footerModelsStatus,
  homeNotice,
  modelsSummary,
  removingOldMakesRoom,
  spaceProblem,
} from './model-download'

const models = [
  { id: 'a', sizeBytes: 600 },
  { id: 'b', sizeBytes: 400 },
]

describe('aggregateProgress', () => {
  it('sums received bytes across models', () => {
    const r = aggregateProgress(models, {
      a: { id: 'a', phase: 'downloading', receivedBytes: 300, totalBytes: 600 },
      b: { id: 'b', phase: 'downloading', receivedBytes: 100, totalBytes: 400 },
    })
    expect(r).toEqual({ receivedBytes: 400, totalBytes: 1000, percent: 40 })
  })

  it('counts a ready model in full and an unstarted one as zero', () => {
    const r = aggregateProgress(models, {
      a: { id: 'a', phase: 'ready', receivedBytes: 0, totalBytes: 600 },
    })
    expect(r.percent).toBe(60)
  })

  it('is 0 with nothing to download', () => {
    expect(aggregateProgress([], {}).percent).toBe(0)
  })
})

describe('spaceProblem', () => {
  it('flags an unwritable folder first, then too little space', () => {
    expect(spaceProblem(100, { writable: false, freeBytes: 1e12 })).toBe('NOT_WRITABLE')
    expect(spaceProblem(100, { writable: true, freeBytes: 100 }, 50)).toBe('DISK_SPACE')
    expect(spaceProblem(100, { writable: true, freeBytes: 150 }, 50)).toBeNull()
    expect(spaceProblem(100, null)).toBeNull()
  })
})

const model = (
  id: string,
  state: 'ready' | 'not-installed' | 'downloading',
  over: { updateAvailable?: boolean; freedBytes?: number } = {},
) => ({
  id,
  sizeBytes: id === 'a' ? 600 : 400,
  state,
  updateAvailable: false,
  freedBytes: 0,
  ...over,
})
const idle = { run: 'idle' as const, queue: [], progress: {} }

describe('modelsSummary', () => {
  it('is ready when every model is installed', () => {
    expect(modelsSummary([model('a', 'ready')], {}).status).toBe('ready')
  })

  it('is missing when a model is not installed, with the size still to fetch', () => {
    const s = modelsSummary([model('a', 'ready'), model('b', 'not-installed')], {})
    expect(s.status).toBe('missing')
    expect(s.aggregate.totalBytes).toBe(400)
  })

  it('is an update only when nothing left is new', () => {
    const old = { updateAvailable: true, freedBytes: 900 }
    expect(modelsSummary([model('a', 'not-installed', old)], {})).toMatchObject({
      status: 'update',
      freedBytes: 900,
    })
    expect(
      modelsSummary([model('a', 'not-installed', old), model('b', 'not-installed')], {}).status,
    ).toBe('missing')
  })

  it('is downloading with live percent over the downloading models', () => {
    const s = modelsSummary([model('a', 'downloading'), model('b', 'not-installed')], {
      a: { id: 'a', phase: 'downloading', receivedBytes: 300, totalBytes: 600 },
    })
    expect(s.status).toBe('downloading')
    expect(s.aggregate.percent).toBe(50)
  })

  it('follows the whole run of the queue, also between two models', () => {
    const models = [model('a', 'ready'), model('b', 'not-installed')]
    const run = {
      run: 'downloading' as const,
      queue: models,
      progress: { a: { id: 'a', phase: 'ready' as const, receivedBytes: 600, totalBytes: 600 } },
    }
    expect(modelsSummary(models, {}, run)).toMatchObject({
      status: 'downloading',
      aggregate: { percent: 60 },
    })
  })
})

describe('homeNotice', () => {
  it('says nothing while the models are unknown or when all is well', () => {
    expect(homeNotice(null, {}, idle, true)).toBeNull()
    expect(homeNotice([model('a', 'ready')], {}, idle, true)).toBeNull()
  })

  it('puts being offline before anything about models', () => {
    expect(homeNotice([model('a', 'not-installed')], {}, idle, false)).toEqual({ kind: 'offline' })
  })

  it('asks for a download or an update with its size', () => {
    expect(homeNotice([model('a', 'not-installed')], {}, idle, true)).toEqual({
      kind: 'missing',
      downloadBytes: 600,
    })
    const old = model('b', 'not-installed', { updateAvailable: true, freedBytes: 50 })
    expect(homeNotice([old], {}, idle, true)).toEqual({
      kind: 'update',
      downloadBytes: 400,
      freedBytes: 50,
    })
  })
})

describe('footerModelsStatus', () => {
  it('is ready only when every model is installed, and tells updates from missing', () => {
    expect(footerModelsStatus(null)).toBe('ready')
    expect(footerModelsStatus([model('a', 'ready')])).toBe('ready')
    expect(footerModelsStatus([model('a', 'ready'), model('b', 'not-installed')])).toBe('missing')
    expect(footerModelsStatus([model('a', 'not-installed', { updateAvailable: true })])).toBe(
      'update',
    )
  })
  it('shows downloading while any model downloads', () => {
    expect(footerModelsStatus([model('a', 'not-installed'), model('b', 'downloading')])).toBe(
      'downloading',
    )
  })
})

describe('removingOldMakesRoom', () => {
  const models = [{ sizeBytes: 200, freedBytes: 1000 }]
  const disk = (freeBytes: number) => ({ writable: true, freeBytes })

  it('is offered only when the download fits after the old files are deleted', () => {
    expect(removingOldMakesRoom(models, disk(100), 0)).toBe(true)
    expect(removingOldMakesRoom(models, disk(500), 0)).toBe(false)
    expect(removingOldMakesRoom([{ sizeBytes: 2000, freedBytes: 1000 }], disk(100), 0)).toBe(false)
    expect(removingOldMakesRoom([{ sizeBytes: 200, freedBytes: 0 }], disk(100), 0)).toBe(false)
    expect(removingOldMakesRoom(models, { writable: false, freeBytes: 100 }, 0)).toBe(false)
    expect(removingOldMakesRoom(models, null, 0)).toBe(false)
  })
})
