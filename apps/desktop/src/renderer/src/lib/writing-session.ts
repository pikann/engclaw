import type {
  EngclawApi,
  WritingAttempt,
  WritingErrorCode,
  WritingPiece,
  WritingType,
} from '@engclaw/ipc-contract'
import { WRITING_TASKS } from '../../../shared/writing'

/** How long typing has to pause before the draft is saved. */
const SAVE_DELAY_MS = 600
const LAST_KEY = 'engclaw.writing.last'

export type WritingFields = {
  type: WritingType
  question: string
  figure: string
  draft: string
}

export interface WritingFailureState {
  code: WritingErrorCode
  detail?: string | undefined
}

export interface WritingState extends WritingFields {
  id: string
  attempts: WritingAttempt[]
  /** The attempt whose feedback is shown; null shows none. */
  shown: string | null
  checking: boolean
  error: WritingFailureState | null
  rewriting: boolean
  rewriteError: WritingFailureState | null
  suggesting: boolean
  /** A suggested question waiting to replace one already typed. */
  suggestion: string | null
  suggestError: WritingFailureState | null
  /** When the exam timer runs out; null while it is off. */
  timerEndsAt: number | null
}

export interface WritingSession {
  get(): WritingState
  subscribe(listener: () => void): () => void
  set(patch: Partial<WritingFields>): void
  /** Saves what is typed now instead of after the pause. */
  flush(): Promise<void>
  /** Takes what the store holds, which another computer may have changed. */
  reload(): Promise<void>
  open(id: string): Promise<void>
  start(type?: WritingType): Promise<void>
  remove(id: string): Promise<void>
  show(attemptId: string): void
  check(): Promise<void>
  cancelCheck(): void
  rewrite(): Promise<void>
  cancelRewrite(): void
  suggest(): Promise<void>
  cancelSuggestion(): void
  takeSuggestion(accept: boolean): void
  toggleTimer(): void
}

type Deps = {
  api: EngclawApi['writing']
  storage: Pick<Storage, 'getItem' | 'setItem'>
  newId?: () => string
  now?: () => number
}

/** Nothing typed yet: not worth keeping. */
const empty = (s: WritingFields): boolean => !s.question && !s.figure && !s.draft

const FAILED: WritingFailureState = { code: 'FAILED' }

/**
 * The piece being written. It lives outside the page, so that a check goes on and nothing typed is
 * lost while the user is somewhere else.
 */
export function createWritingSession({
  api,
  storage,
  newId = () => crypto.randomUUID(),
  now = Date.now,
}: Deps): WritingSession {
  const fresh = (type: WritingType, id = newId()): WritingState => ({
    id,
    type,
    question: '',
    figure: '',
    draft: '',
    attempts: [],
    shown: null,
    checking: false,
    error: null,
    rewriting: false,
    rewriteError: null,
    suggesting: false,
    suggestion: null,
    suggestError: null,
    timerEndsAt: null,
  })
  let state = fresh('task2', storage.getItem(LAST_KEY) ?? newId())
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let dirty = false
  /** Whether the store has this piece. */
  let stored = false
  let saving: Promise<unknown> = Promise.resolve()
  const requests: { check?: string; rewrite?: string; suggest?: string } = {}
  /** Which choice of piece is the latest: an earlier one that is still loading is dropped. */
  let selection = 0

  const update = (patch: Partial<WritingState>): void => {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  }

  const flush = async (): Promise<void> => {
    clearTimeout(timer)
    if (dirty && (stored || !empty(state))) {
      dirty = false
      stored = true
      const { id, type, question, figure, draft } = state
      storage.setItem(LAST_KEY, id)
      saving = saving
        .then(() => api.save({ id, type, question, figure, draft }))
        .catch(() => {
          // Still only here: the next pause or check tries again.
          dirty = true
        })
    }
    await saving
  }

  const set = (patch: Partial<WritingFields>): void => {
    update(patch)
    dirty = true
    clearTimeout(timer)
    timer = setTimeout(() => void flush(), SAVE_DELAY_MS)
  }

  const cancel = (name: keyof typeof requests): void => {
    const id = requests[name]
    delete requests[name]
    if (id) void api.cancel(id)
  }

  /** Leaves the piece on screen: it is saved, and its requests are stopped. */
  const leave = async (): Promise<void> => {
    await flush()
    cancel('check')
    cancel('rewrite')
    cancel('suggest')
    update({ checking: false, rewriting: false, suggesting: false })
  }

  const load = (piece: WritingPiece): void => {
    const { id, type, question, figure, draft, attempts } = piece
    stored = true
    dirty = false
    storage.setItem(LAST_KEY, id)
    update({
      ...fresh(type, id),
      question,
      figure,
      draft,
      attempts,
      shown: attempts.at(-1)?.id ?? null,
    })
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set,
    flush,
    async reload() {
      await flush()
      if (dirty || state.checking || state.rewriting || state.suggesting) return
      const { id } = state
      const piece = await api.get(id)
      if (dirty || state.id !== id) return
      if (piece) {
        const shown = piece.attempts.some((a) => a.id === state.shown)
          ? state.shown
          : (piece.attempts.at(-1)?.id ?? null)
        const { timerEndsAt, error } = state
        load(piece)
        update({ shown, timerEndsAt, error })
      } else if (stored) {
        // Deleted since, here or on another computer.
        stored = false
        update(fresh(state.type))
      }
    },
    async open(id) {
      const chosen = ++selection
      await leave()
      const piece = await api.get(id)
      // Typed into the piece still on screen while this one loaded.
      await flush()
      if (piece && chosen === selection) load(piece)
    },
    async start(type = state.type) {
      const chosen = ++selection
      await leave()
      if (chosen !== selection) return
      stored = false
      dirty = false
      update(fresh(type))
    },
    async remove(id) {
      if (id === state.id) {
        cancel('check')
        cancel('rewrite')
        clearTimeout(timer)
        dirty = false
        await saving
      }
      await api.remove(id)
      if (id === state.id) {
        stored = false
        update(fresh(state.type))
      }
    },
    show: (shown) => update({ shown, rewriteError: null }),
    async check() {
      if (state.checking || !state.draft.trim()) return
      dirty ||= !stored
      update({ checking: true, error: null })
      const requestId = newId()
      requests.check = requestId
      const { id } = state
      await flush()
      // Another piece is on screen by now: this answer is not for it.
      const current = (): boolean => requests.check === requestId && state.id === id
      if (!current()) return
      try {
        const reply = await api.check(requestId, id)
        if (!current()) return
        if (reply.ok)
          update({
            checking: false,
            attempts: [...state.attempts, reply.attempt],
            shown: reply.attempt.id,
          })
        else
          update({
            checking: false,
            error: reply.code === 'CANCELLED' ? null : reply,
          })
      } catch {
        if (current()) update({ checking: false, error: FAILED })
      }
    },
    cancelCheck() {
      cancel('check')
      update({ checking: false })
    },
    async rewrite() {
      const attemptId = state.shown
      if (!attemptId || state.rewriting) return
      const requestId = newId()
      requests.rewrite = requestId
      update({ rewriting: true, rewriteError: null })
      const reply = await api
        .rewrite(requestId, attemptId)
        .catch(() => ({ ok: false as const, ...FAILED }))
      if (requests.rewrite !== requestId) return
      if (reply.ok)
        update({
          rewriting: false,
          attempts: state.attempts.map((a) =>
            a.id === attemptId ? { ...a, rewrite: reply.rewrite } : a,
          ),
        })
      else update({ rewriting: false, rewriteError: reply.code === 'CANCELLED' ? null : reply })
    },
    cancelRewrite() {
      cancel('rewrite')
      update({ rewriting: false })
    },
    async suggest() {
      const { type } = state
      if (state.suggesting || (type !== 'task2' && type !== 'general_task1')) return
      const requestId = newId()
      requests.suggest = requestId
      update({ suggesting: true, suggestion: null, suggestError: null })
      const reply = await api
        .question({ requestId, type })
        .catch(() => ({ ok: false as const, ...FAILED }))
      if (requests.suggest !== requestId) return
      if (!reply.ok)
        update({ suggesting: false, suggestError: reply.code === 'CANCELLED' ? null : reply })
      else if (state.question.trim()) update({ suggesting: false, suggestion: reply.question })
      else {
        update({ suggesting: false })
        set({ question: reply.question })
      }
    },
    cancelSuggestion() {
      cancel('suggest')
      update({ suggesting: false })
    },
    takeSuggestion(accept) {
      const question = state.suggestion
      update({ suggestion: null })
      if (accept && question) set({ question })
    },
    toggleTimer() {
      const task = WRITING_TASKS[state.type]
      update({
        timerEndsAt: state.timerEndsAt || !task ? null : now() + task.minutes * 60_000,
      })
    },
  }
}

let session: WritingSession | null = null

/** The one session of this window. */
export function writingSession(): WritingSession {
  if (!session) {
    session = createWritingSession({ api: window.engclaw.writing, storage: localStorage })
    window.addEventListener('beforeunload', () => void session?.flush())
    void session.reload()
  }
  return session
}
