import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngclawApi, WritingAttempt, WritingPiece } from '@engclaw/ipc-contract'
import { createWritingSession } from './writing-session'

const attempt: WritingAttempt = {
  id: 'a1',
  createdAt: 1,
  text: 'Hello',
  rewrite: null,
  feedback: { criteria: null, overall: null, corrections: [], priorities: [], words: 1 },
}

function setup(stored: WritingPiece | null = null) {
  const api = {
    list: vi.fn(),
    get: vi.fn().mockResolvedValue(stored),
    save: vi.fn().mockResolvedValue(null),
    remove: vi.fn().mockResolvedValue(null),
    check: vi.fn().mockResolvedValue({ ok: true, attempt }),
    rewrite: vi.fn().mockResolvedValue({ ok: true, rewrite: 'Hello there' }),
    question: vi.fn().mockResolvedValue({ ok: true, question: 'Why?' }),
    cancel: vi.fn().mockResolvedValue(null),
  } satisfies EngclawApi['writing']
  let n = 0
  const session = createWritingSession({
    api,
    storage: { getItem: () => stored?.id ?? null, setItem: () => undefined },
    newId: () => `id-${++n}`,
  })
  return { api, session }
}

describe('writing session', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('saves the draft after typing pauses, and nothing for an empty piece', async () => {
    const { api, session } = setup()
    await session.flush()
    session.set({ draft: 'H' })
    session.set({ draft: 'Hello' })
    expect(api.save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(600)
    expect(api.save).toHaveBeenCalledTimes(1)
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ draft: 'Hello' }))
  })

  it('saves before checking and shows the new attempt', async () => {
    const { api, session } = setup()
    session.set({ draft: 'Hello' })
    await session.check()
    expect(api.save.mock.invocationCallOrder[0]).toBeLessThan(
      api.check.mock.invocationCallOrder[0]!,
    )
    expect(session.get()).toMatchObject({ checking: false, shown: 'a1', attempts: [attempt] })
    await session.rewrite()
    expect(session.get().attempts[0]!.rewrite).toBe('Hello there')
  })

  it('keeps the text when a check fails, and ignores an answer after cancel', async () => {
    const { api, session } = setup()
    session.set({ draft: 'Hello' })
    api.check.mockResolvedValueOnce({ ok: false, code: 'TIMEOUT' })
    await session.check()
    expect(session.get()).toMatchObject({ draft: 'Hello', error: { code: 'TIMEOUT' } })

    let answer: (value: unknown) => void = () => undefined
    api.check.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const pending = session.check()
    await vi.advanceTimersByTimeAsync(0)
    session.cancelCheck()
    answer({ ok: true, attempt })
    await pending
    expect(api.cancel).toHaveBeenCalled()
    expect(session.get()).toMatchObject({ checking: false, attempts: [] })
  })

  it('never replaces a typed question without asking', async () => {
    const { session } = setup()
    await session.suggest()
    expect(session.get().question).toBe('Why?')
    await session.suggest()
    expect(session.get().suggestion).toBe('Why?')
    session.set({ question: 'Mine' })
    session.takeSuggestion(false)
    expect(session.get()).toMatchObject({ question: 'Mine', suggestion: null })
  })

  it('brings back the last piece, and starts over once it was deleted', async () => {
    const piece: WritingPiece = {
      id: 'p1',
      type: 'free',
      question: '',
      figure: '',
      draft: 'Hello',
      createdAt: 1,
      updatedAt: 1,
      attempts: [attempt],
    }
    const { api, session } = setup(piece)
    await session.reload()
    expect(session.get()).toMatchObject({ id: 'p1', draft: 'Hello', shown: 'a1' })
    api.get.mockResolvedValue(null)
    await session.reload()
    expect(session.get()).toMatchObject({ draft: '', attempts: [] })
  })

  it('does not let a piece that loads late replace what was opened after it', async () => {
    const { api, session } = setup()
    let answer: (value: unknown) => void = () => undefined
    api.get.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const opening = session.open('p1')
    await vi.advanceTimersByTimeAsync(0)
    await session.start('free')
    answer({ id: 'p1', type: 'task2', question: '', figure: '', draft: 'Late', attempts: [] })
    await opening
    expect(session.get()).toMatchObject({ type: 'free', draft: '' })
  })
})
