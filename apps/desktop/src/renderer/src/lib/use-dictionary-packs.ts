import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type {
  DictionaryPack,
  DictionaryPackDownloadRequest,
  LearningLanguage,
  ModelProgress,
} from '@engclaw/ipc-contract'

type Failure = NonNullable<ModelProgress['error']>
interface Downloads {
  progress: Record<string, ModelProgress>
  errors: Record<string, Failure>
}

/**
 * Downloads belong to the app, not to a screen: their progress and failures outlive the page that
 * started them, so setup can move on while a pack arrives.
 */
let current: Downloads = { progress: {}, errors: {} }
const listeners = new Set<() => void>()
const finished = new Set<(event: ModelProgress) => void>()
let listening = false

const without = <T>(record: Record<string, T>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== id))

function update(next: Downloads): void {
  current = next
  listeners.forEach((l) => l())
}

function listen(): void {
  if (listening) return
  listening = true
  window.engclaw.dictionary.onPackProgress((event) => {
    update({ ...current, progress: { ...current.progress, [event.id]: event } })
    if (event.phase !== 'downloading' && event.phase !== 'verifying')
      finished.forEach((l) => l(event))
  })
}

export async function downloadPack(request: DictionaryPackDownloadRequest): Promise<void> {
  listen()
  const { id } = request
  update({ progress: without(current.progress, id), errors: without(current.errors, id) })
  const result = await window.engclaw.dictionary
    .downloadPack(request)
    .catch(() => ({ ok: false as const, code: 'NETWORK' as const }))
  if (!result.ok && result.code !== 'CANCELLED')
    update({ ...current, errors: { ...current.errors, [id]: result.code } })
  finished.forEach((l) => l({ id, phase: 'ready', receivedBytes: 0, totalBytes: 0 }))
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const snapshot = () => current

/** The ready-made dictionaries of one learning language and their downloads. */
export function useDictionaryPacks(language: LearningLanguage, onChanged?: () => void) {
  const [packs, setPacks] = useState<DictionaryPack[] | null>(null)
  const downloads = useSyncExternalStore(subscribe, snapshot, snapshot)
  const changed = useRef(onChanged)
  changed.current = onChanged

  const refresh = useCallback(
    () => window.engclaw.dictionary.packs({ language }).then(setPacks, () => setPacks([])),
    [language],
  )
  useEffect(() => {
    listen()
    void refresh()
    const done = () => {
      void refresh()
      changed.current?.()
    }
    finished.add(done)
    return () => void finished.delete(done)
  }, [refresh])

  const download = useCallback(async (request: string | DictionaryPackDownloadRequest) => {
    const full = typeof request === 'string' ? { id: request } : request
    setPacks(
      (list) => list?.map((x) => (x.id === full.id ? { ...x, downloading: true } : x)) ?? null,
    )
    await downloadPack(full)
  }, [])

  return {
    packs,
    progress: downloads.progress,
    errors: downloads.errors,
    refresh,
    download,
    cancel: (id: string) => void window.engclaw.dictionary.cancelPack({ id }),
  }
}
