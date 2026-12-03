import { useCallback, useEffect, useState } from 'react'
import type { InstalledDictionary, LearningLanguage } from '@engclaw/ipc-contract'
import { moved } from '@/lib/dictionaries'

/** The dictionaries installed for one learning language, and the choices about them. */
export function useDictionaries(language: LearningLanguage) {
  const [list, setList] = useState<InstalledDictionary[] | null>(null)
  const [failed, setFailed] = useState(false)

  const apply = useCallback(async (request: Promise<InstalledDictionary[]>) => {
    try {
      setList(await request)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])
  const refresh = useCallback(
    () => apply(window.engclaw.dictionary.list({ language })),
    [apply, language],
  )
  useEffect(() => {
    void refresh()
  }, [refresh])

  const configure = (action: 'enable' | 'disable' | 'default', id: string) =>
    apply(window.engclaw.dictionary.configure({ language, action, id }))

  return {
    list,
    failed,
    refresh,
    setEnabled: (id: string, on: boolean) => configure(on ? 'enable' : 'disable', id),
    setDefault: (id: string) => configure('default', id),
    move: (id: string, by: -1 | 1) =>
      apply(
        window.engclaw.dictionary.configure({
          language,
          action: 'order',
          ids: moved(
            (list ?? []).map((d) => d.id),
            id,
            by,
          ),
        }),
      ),
    remove: (id: string) => apply(window.engclaw.dictionary.remove({ language, id })),
  }
}
