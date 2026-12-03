import type { DictionaryLookupResult } from '@engclaw/ipc-contract'

const BUILTIN = { en: 'builtin-en', zh: 'cc-cedict' } as const

export interface DictionaryChoice {
  id: string
  name: string
  builtin: boolean
}

/**
 * The dictionaries a word can be read in: those in use that have it, the default first, and the
 * built-in word page last when it is switched off but has the word.
 */
export function dictionaryChoices(
  found: DictionaryLookupResult | null,
  hasBuiltin: boolean,
  language: 'en' | 'zh',
): DictionaryChoice[] {
  const id = BUILTIN[language]
  const name = language === 'zh' ? 'CC-CEDICT' : 'Engclaw English'
  const choices = (found?.results ?? [])
    .filter((r) => r.dictionaryId !== id || hasBuiltin)
    .map((r) => ({ id: r.dictionaryId, name: r.name, builtin: r.dictionaryId === id }))
  if (hasBuiltin && !choices.some((c) => c.builtin)) choices.push({ id, name, builtin: true })
  return choices
}
