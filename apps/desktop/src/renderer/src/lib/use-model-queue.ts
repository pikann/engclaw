import { useSyncExternalStore } from 'react'
import { createModelQueue, type ModelQueue, type QueueState } from './model-queue'

/** The preload bridge, looked up at call time: rendering a dialog that is closed needs none. */
const bridge = () => window.engclaw.models
const shared: ModelQueue = createModelQueue({
  list: () => bridge().list(),
  download: (req) => bridge().download(req),
  cancel: (req) => bridge().cancel(req),
  discard: (req) => bridge().discard(req),
  removeOld: (req) => bridge().removeOld(req),
  onProgress: (cb) => bridge().onProgress(cb),
})

export function useModelQueue(): QueueState & Omit<ModelQueue, 'getState' | 'subscribe'> {
  const { getState, subscribe, ...actions } = shared
  return { ...useSyncExternalStore(subscribe, getState, getState), ...actions }
}
