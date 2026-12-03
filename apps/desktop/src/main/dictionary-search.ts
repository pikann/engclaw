import { normalizeKey } from '@engclaw/dictionary'
import type { DictionarySearchResult } from '@engclaw/ipc-contract'

/**
 * The built-in results with the words only installed dictionaries have: the exact word first,
 * then the shorter ones, and guesses at a misspelling last.
 */
export function mergeResults(
  builtin: DictionarySearchResult[],
  installed: { word: string; from: string }[],
  query: string,
  limit: number,
): DictionarySearchResult[] {
  const known = new Set(builtin.map((r) => normalizeKey(r.word)))
  const others: DictionarySearchResult[] = installed
    .filter((r) => !known.has(normalizeKey(r.word)))
    .map((r) => ({ id: -1, word: r.word, from: r.from, match: 'prefix' }))
  if (!others.length) return builtin
  const wanted = normalizeKey(query)
  const exact = (r: DictionarySearchResult) =>
    normalizeKey(r.word) === wanted || r.traditional === wanted
  const prefix = [...builtin.filter((r) => r.match === 'prefix'), ...others].sort(
    (a, b) => Number(exact(b)) - Number(exact(a)) || a.word.length - b.word.length,
  )
  return [...prefix, ...builtin.filter((r) => r.match !== 'prefix')].slice(0, limit)
}
