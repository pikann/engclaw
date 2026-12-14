import { net } from 'electron'
import { IPC } from '@engclaw/ipc-contract'
import { handle } from './ipc'
import type { ProviderConfig } from './llm/provider'
import { WritingCoach } from './llm/writing'
import type { Store } from './store'

/** The writing coach and the pieces it keeps (ENGC-322, ENGC-323). */
export function registerWritingHandlers(
  providerConfig: () => ProviderConfig | null,
  store: Store,
  appLanguage: () => string,
): void {
  const coach = new WritingCoach({
    loadConfig: providerConfig,
    fetch: (url, init) => net.fetch(url, init),
  })
  handle(IPC.writingList, () => store.writing.list())
  handle(IPC.writingGet, ({ id }) => store.writing.get(id))
  handle(IPC.writingSave, (req) => {
    store.writing.save(req)
    return null
  })
  handle(IPC.writingDelete, ({ id }) => {
    store.writing.remove(id)
    return null
  })
  handle(IPC.writingCheck, async ({ requestId, id }) => {
    const piece = store.writing.get(id)
    const text = piece?.draft.trim()
    if (!piece || !text) return { ok: false, code: 'FAILED' }
    const result = await coach.check(requestId, { ...piece, text }, appLanguage())
    if (!result.ok) return result
    const attempt = store.writing.addAttempt(id, text, result.feedback)
    return attempt ? { ok: true, attempt } : { ok: false, code: 'CANCELLED' }
  })
  handle(IPC.writingRewrite, async ({ requestId, attemptId }) => {
    const found = store.writing.attempt(attemptId)
    if (!found) return { ok: false, code: 'FAILED' }
    // Asked once: what was written is kept and not paid for again.
    if (found.attempt.rewrite) return { ok: true, rewrite: found.attempt.rewrite }
    const result = await coach.rewrite(requestId, { ...found.piece, text: found.attempt.text })
    if (result.ok) store.writing.setRewrite(attemptId, result.rewrite)
    return result
  })
  handle(IPC.writingQuestion, (req) => coach.question(req))
  handle(IPC.writingCancel, ({ requestId }) => {
    coach.cancel(requestId)
    return null
  })
}
