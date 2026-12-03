import type {
  DictionaryImportError,
  DictionaryImportProgress,
  InstalledDictionary,
} from '@engclaw/ipc-contract'

/** A language's name in the interface language, or the tag when the platform does not know it. */
export function languageName(tag: string, inLanguage: string): string {
  try {
    return new Intl.DisplayNames([inLanguage], { type: 'language' }).of(tag) ?? tag
  } catch {
    return tag
  }
}

/** The list with `id` one place earlier or later; unchanged at either end. */
export function moved(ids: readonly string[], id: string, by: -1 | 1): string[] {
  const from = ids.indexOf(id)
  const to = from + by
  const next = [...ids]
  if (from < 0 || to < 0 || to >= ids.length) return next
  next.splice(from, 1)
  next.splice(to, 0, id)
  return next
}

/** Whether switching this dictionary off would leave none in use. */
export const isLastInUse = (
  list: readonly Pick<InstalledDictionary, 'id' | 'enabled'>[],
  id: string,
): boolean => !list.some((d) => d.enabled && d.id !== id)

export const importPercent = (progress: DictionaryImportProgress | null): number | null =>
  progress && progress.total > 0
    ? Math.min(100, Math.round((100 * progress.done) / progress.total))
    : null

export const importErrorKey = (code: Exclude<DictionaryImportError, 'cancelled'>) =>
  `dictionaries.importError.${code}` as const

/** The file an import is about, for messages: the first dropped file's name. */
export const fileLabel = (files: readonly { name: string }[]): string => files[0]?.name ?? ''
