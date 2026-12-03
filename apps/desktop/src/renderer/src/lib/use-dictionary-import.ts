import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  DictionaryImportError,
  DictionaryImportInspectResult,
  DictionaryImportPreview,
  DictionaryImportProgress,
  InstalledDictionary,
} from '@engclaw/ipc-contract'
import { fileLabel } from '@/lib/dictionaries'

export type ImportState =
  | { step: 'idle' }
  | { step: 'reading'; token: string; progress: DictionaryImportProgress | null }
  | { step: 'confirm'; token: string; preview: DictionaryImportPreview }
  | {
      step: 'importing'
      token: string
      preview: DictionaryImportPreview
      progress: DictionaryImportProgress | null
    }
  | { step: 'failed'; code: Exclude<DictionaryImportError, 'cancelled'>; file: string }
  | { step: 'done'; dictionary: InstalledDictionary }

export interface ImportChoice {
  name: string
  learningLanguage: 'en' | 'zh'
  targetLanguage: string
}

/** One import from picked or dropped files to an installed dictionary. */
export function useDictionaryImport(onImported?: (dictionary: InstalledDictionary) => void) {
  const [state, setState] = useState<ImportState>({ step: 'idle' })
  /** The import the page is waiting for; answers for any other are ignored. */
  const current = useRef<string | null>(null)
  const imported = useRef(onImported)
  imported.current = onImported

  useEffect(() => {
    const stop = window.engclaw.dictionary.onImportProgress((progress) => {
      setState((s) =>
        (s.step === 'reading' || s.step === 'importing') && s.token === progress.token
          ? { ...s, progress }
          : s,
      )
    })
    return () => {
      stop()
      // Leaving the page abandons an unfinished import, so nothing is left behind.
      if (current.current)
        void window.engclaw.dictionary.importCancel({ token: current.current }).catch(() => {})
    }
  }, [])

  const inspect = useCallback(
    async (request: (token: string) => Promise<DictionaryImportInspectResult>, file: string) => {
      if (current.current) return
      const token = crypto.randomUUID()
      current.current = token
      setState({ step: 'reading', token, progress: null })
      const result = await request(token).catch((): DictionaryImportInspectResult => ({
        ok: false,
        code: 'failed',
        message: '',
      }))
      if (current.current !== token) return
      if (result.ok) return setState({ step: 'confirm', token, preview: result.preview })
      current.current = null
      setState(
        result.code === 'cancelled'
          ? { step: 'idle' }
          : { step: 'failed', code: result.code, file },
      )
    },
    [],
  )

  const cancel = useCallback(() => {
    const token = current.current
    current.current = null
    setState({ step: 'idle' })
    if (token) void window.engclaw.dictionary.importCancel({ token }).catch(() => {})
  }, [])

  const start = async (choice: ImportChoice) => {
    if (state.step !== 'confirm') return
    const { token, preview } = state
    setState({ step: 'importing', token, preview, progress: null })
    const result = await window.engclaw.dictionary
      .importStart({ token, ...choice })
      .catch(() => ({ ok: false as const, code: 'failed' as const, message: '' }))
    if (current.current !== token) return
    current.current = null
    if (result.ok) {
      setState({ step: 'done', dictionary: result.dictionary })
      imported.current?.(result.dictionary)
    } else
      setState(
        result.code === 'cancelled'
          ? { step: 'idle' }
          : { step: 'failed', code: result.code, file: choice.name },
      )
  }

  return {
    state,
    busy: state.step === 'reading' || state.step === 'confirm' || state.step === 'importing',
    pick: () => inspect((token) => window.engclaw.dictionary.importPick({ token }), ''),
    drop: (files: File[]) =>
      files.length
        ? inspect(
            (token) => window.engclaw.dictionary.importFiles({ token }, files.slice(0, 40)),
            fileLabel(files),
          )
        : Promise.resolve(),
    start,
    cancel,
  }
}
