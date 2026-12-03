import { useCallback, useEffect, useRef, useState } from 'react'
import type { DictionaryPack, LearningLanguage, ModelProgress } from '@engclaw/ipc-contract'

/** The ready-made dictionaries of one learning language and their downloads. */
export function useDictionaryPacks(language: LearningLanguage, onInstalled?: () => void) {
  const [packs, setPacks] = useState<DictionaryPack[] | null>(null)
  const [progress, setProgress] = useState<Record<string, ModelProgress>>({})
  const [errors, setErrors] = useState<Record<string, NonNullable<ModelProgress['error']>>>({})
  const installed = useRef(onInstalled)
  installed.current = onInstalled

  const refresh = useCallback(
    () => window.engclaw.dictionary.packs({ language }).then(setPacks, () => setPacks([])),
    [language],
  )
  useEffect(() => {
    void refresh()
    return window.engclaw.dictionary.onPackProgress((event) => {
      setProgress((p) => ({ ...p, [event.id]: event }))
      if (event.phase === 'downloading' || event.phase === 'verifying') return
      void refresh()
      if (event.phase === 'ready') installed.current?.()
    })
  }, [refresh])

  const download = useCallback(
    async (id: string) => {
      setErrors((e) => Object.fromEntries(Object.entries(e).filter(([key]) => key !== id)))
      setProgress((p) => Object.fromEntries(Object.entries(p).filter(([key]) => key !== id)))
      setPacks((list) => list?.map((x) => (x.id === id ? { ...x, downloading: true } : x)) ?? null)
      const result = await window.engclaw.dictionary
        .downloadPack({ id })
        .catch(() => ({ ok: false as const, code: 'NETWORK' as const }))
      if (!result.ok && result.code !== 'CANCELLED') setErrors((e) => ({ ...e, [id]: result.code }))
      await refresh()
      return result.ok
    },
    [refresh],
  )

  return {
    packs,
    progress,
    errors,
    refresh,
    download,
    cancel: (id: string) => void window.engclaw.dictionary.cancelPack({ id }),
  }
}
