import type { DictionaryPack, ModelProgress } from '@engclaw/ipc-contract'

/** The pack language an interface language reads: regional variants share a pack. */
export function packLanguage(interfaceLanguage: string): string {
  const base = interfaceLanguage.split('-')[0]!.toLowerCase()
  return base === 'no' ? 'nb' : base
}

/** Whether this pack is written in the interface language. */
export const isForReader = (pack: Pick<DictionaryPack, 'targetLanguage'>, language: string) =>
  pack.targetLanguage === packLanguage(language)

/** Packs not installed yet whose language, in itself or as shown, matches the search. */
export function offeredPacks(
  packs: readonly DictionaryPack[],
  query: string,
  names: (tag: string) => string[],
  interfaceLanguage: string,
): DictionaryPack[] {
  const wanted = query.trim().toLowerCase()
  return packs
    .filter((p) => !p.installed)
    .filter(
      (p) =>
        !wanted ||
        [p.name, p.targetLanguage, ...names(p.targetLanguage)].some((text) =>
          text.toLowerCase().includes(wanted),
        ),
    )
    .sort(
      (a, b) =>
        Number(isForReader(b, interfaceLanguage)) - Number(isForReader(a, interfaceLanguage)) ||
        names(a.targetLanguage)[0]!.localeCompare(names(b.targetLanguage)[0]!, interfaceLanguage),
    )
}

export const packErrorKey = (code: NonNullable<ModelProgress['error']>) =>
  code === 'DISK_SPACE' ? ('dictionaries.noSpace' as const) : (`models.error.${code}` as const)
