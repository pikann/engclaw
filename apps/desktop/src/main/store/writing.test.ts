import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { WritingFeedback } from '@engclaw/ipc-contract'
import { openStore, type Store } from '.'

const feedback: WritingFeedback = {
  criteria: null,
  overall: null,
  corrections: [],
  priorities: ['Articles'],
  words: 2,
}
const piece = { id: 'p1', type: 'free' as const, question: '', figure: '', draft: 'Hello there' }

describe('WritingStore', () => {
  let dir: string
  let store: Store
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'engclaw-writing-'))
    store = openStore(join(dir, 'db.sqlite'))
  })
  afterEach(() => {
    store.db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('keeps a draft, its attempts and the improved version', () => {
    store.writing.save(piece)
    const id = piece.id
    store.writing.save({ ...piece, draft: 'Hello again' })
    const first = store.writing.addAttempt(id, 'Hello again', feedback)!
    store.writing.setRewrite(first.id, 'Hello once more')
    const second = store.writing.addAttempt(id, 'Hello once more', { ...feedback, overall: 6 })!
    expect(store.writing.get(id)).toMatchObject({
      draft: 'Hello again',
      attempts: [{ id: first.id, rewrite: 'Hello once more' }, { id: second.id }],
    })
    expect(store.writing.list()).toMatchObject([{ id, attempts: 2, overall: 6 }])
    expect(store.writing.attempt(second.id)?.piece.id).toBe(id)
  })

  it('does not touch a piece saved unchanged', async () => {
    store.writing.save(piece)
    const id = piece.id
    const before = store.writing.get(id)!.updatedAt
    await new Promise((resolve) => setTimeout(resolve, 5))
    store.writing.save(piece)
    expect(store.writing.get(id)!.updatedAt).toBe(before)
  })

  it('lists a piece checked last first, without changing the piece', async () => {
    const wait = () => new Promise((resolve) => setTimeout(resolve, 5))
    store.writing.save(piece)
    await wait()
    store.writing.save({ ...piece, id: 'p2' })
    const before = store.writing.get('p1')!.updatedAt
    await wait()
    const attempt = store.writing.addAttempt('p1', 'Hello there', feedback)!
    expect(store.writing.list().map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(store.writing.list()[0]!.updatedAt).toBe(attempt.createdAt)
    expect(store.writing.get('p1')!.updatedAt).toBe(before)
  })

  it('removes a piece with its attempts, and everything on delete all', () => {
    store.writing.save(piece)
    const id = piece.id
    const attempt = store.writing.addAttempt(id, 'Hello there', feedback)!
    store.writing.remove(id)
    expect(store.writing.get(id)).toBeNull()
    expect(store.writing.attempt(attempt.id)).toBeNull()
    expect(store.writing.addAttempt(id, 'late', feedback)).toBeNull()
    store.writing.save(piece)
    store.deleteAll()
    expect(store.writing.list()).toEqual([])
  })
})
