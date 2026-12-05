import { describe, expect, it, vi } from 'vitest'
import { checkPronunciation } from './pronunciation-check'

const options = { level: 'balanced' } as const

describe('checkPronunciation', () => {
  it('reports missing models so the screen can offer them', async () => {
    const analyze = () =>
      Promise.resolve({ ok: false as const, code: 'MODEL_MISSING' as const, message: 'phone' })
    expect(await checkPronunciation(analyze, options)).toEqual({ problem: 'models' })
  })

  it('reports any other failure, returned or thrown', async () => {
    const returned = () =>
      Promise.resolve({ ok: false as const, code: 'FAILED' as const, message: 'boom' })
    expect(await checkPronunciation(returned, options)).toEqual({ problem: 'failed' })
    expect(await checkPronunciation(() => Promise.reject(new Error('gone')), options)).toEqual({
      problem: 'failed',
    })
  })

  it('tells about a failure only once', async () => {
    vi.resetModules()
    const { tellFailureOnce } = await import('./pronunciation-check')
    expect([tellFailureOnce(), tellFailureOnce(), tellFailureOnce()]).toEqual([true, false, false])
  })
})
