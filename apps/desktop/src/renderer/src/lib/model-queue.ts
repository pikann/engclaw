import type { EngclawApi, ModelOpResult, ModelProgress, ModelStatus } from '@engclaw/ipc-contract'

export type ModelErrorCode = Extract<ModelOpResult, { ok: false }>['code']

export interface QueueState {
  run: 'idle' | 'downloading' | 'paused' | 'failed'
  /** The models of this run, including those already finished. */
  queue: ModelStatus[]
  progress: Record<string, ModelProgress>
  error: ModelErrorCode | null
  /** Old files are being deleted to make room. */
  removing: boolean
  /** Goes up each time a run ends with everything in it downloaded. */
  finished: number
}

type Api = Pick<
  EngclawApi['models'],
  'list' | 'download' | 'cancel' | 'discard' | 'removeOld' | 'onProgress'
>

const IDLE = { run: 'idle', queue: [], progress: {}, error: null, removing: false } as const

/**
 * The one download queue of the window. It lives outside any screen, so a download carries on
 * while the user moves through setup or the app, and every screen shows the same run.
 */
export function createModelQueue(api: Api) {
  let state: QueueState = { ...IDLE, queue: [], finished: 0 }
  const listeners = new Set<() => void>()
  const set = (patch: Partial<QueueState>): void => {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  }
  let subscribed = false
  /** Subscribed on the first run, so that creating the queue touches nothing. */
  const listen = (): void => {
    if (subscribed) return
    subscribed = true
    api.onProgress((e) => {
      if (state.queue.some((m) => m.id === e.id))
        set({ progress: { ...state.progress, [e.id]: e } })
    })
  }

  let stop: 'pause' | 'discard' | null = null
  let current: string | null = null
  let running: Promise<void> | null = null

  /** Deletes the partial files of this run; an installed version is never touched. */
  const discard = async (): Promise<void> => {
    const installed = await api.list()
    for (const m of state.queue)
      if (installed.find((x) => x.id === m.id)?.state !== 'ready') await api.discard({ id: m.id })
    set({ ...IDLE, queue: [] })
  }

  const work = async (): Promise<void> => {
    let skipped = false
    // The queue can grow while this runs, so the length is read on every turn.
    for (let i = 0; i < state.queue.length; i++) {
      const { id } = state.queue[i]!
      let code: ModelErrorCode | null = null
      if (!stop) {
        current = id
        const res = await api.download({ id })
        current = null
        if (!res.ok) code = res.code
      }
      // Someone else (Settings) is downloading this one: leave it to them, and do not count it.
      if (code === 'BUSY') {
        skipped = true
        continue
      }
      if (code && code !== 'CANCELLED') return set({ run: 'failed', error: code })
      if (stop === 'discard') return discard()
      if (stop || code === 'CANCELLED') return set({ run: 'paused' })
    }
    set({ run: 'idle', ...(skipped ? {} : { finished: state.finished + 1 }) })
  }

  /** Downloads the models, or adds them to the run in progress. */
  const start = (models: readonly ModelStatus[]): Promise<void> => {
    if (running) {
      const extra = models.filter((m) => !state.queue.some((q) => q.id === m.id))
      if (extra.length > 0) set({ queue: [...state.queue, ...extra] })
      return running
    }
    if (models.length === 0) return Promise.resolve()
    listen()
    stop = null
    set({ run: 'downloading', queue: [...models], error: null })
    running = work()
      .catch(() => set({ run: 'failed', error: 'NETWORK' }))
      .finally(() => {
        running = null
      })
    return running
  }

  const interrupt = (how: 'pause' | 'discard'): void => {
    // A cancel in progress stays a cancel: pausing it would keep files the user wanted deleted.
    if (stop === 'discard') return
    stop = how
    if (current) void api.cancel({ id: current })
  }

  return {
    getState: (): QueueState => state,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    start,
    resume: (): Promise<void> => start(state.queue),
    /** Stops, keeping the partial files so that resuming continues from them. */
    pause: (): void => interrupt('pause'),
    /** Stops and deletes the partial files. */
    cancel: async (): Promise<void> => {
      if (!running) return discard()
      interrupt('discard')
      await running
    },
    /** Forgets a stopped run. Partial files stay for the next one. */
    reset: (): void => {
      if (!running) set({ ...IDLE, queue: [] })
    },
    /** Deletes the old files first, for a disk that cannot hold old and new. Only on request. */
    removeOldAndStart: async (models: readonly ModelStatus[]): Promise<void> => {
      if (running || state.removing) return
      set({ removing: true })
      const res = await api.removeOld({ ids: models.map((m) => m.id) })
      set({ removing: false })
      if (!res.ok) return set({ run: 'failed', error: res.code, queue: [...models] })
      return start(models)
    },
  }
}

export type ModelQueue = ReturnType<typeof createModelQueue>
