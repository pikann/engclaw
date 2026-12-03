import type { DictionaryWord } from '@engclaw/ipc-contract'

export interface RecentWord {
  id: number
  word: string
}

const RECENT_KEY = 'engclaw.recentWords'

/** Words only an installed dictionary has share the id -1, so those are told apart by spelling. */
const same = (a: RecentWord, b: RecentWord): boolean =>
  a.id === b.id && (a.id >= 0 || a.word === b.word)

export function pushRecent(list: RecentWord[], entry: RecentWord, max = 10): RecentWord[] {
  const { id, word } = entry
  return [{ id, word }, ...list.filter((w) => !same(w, entry))].slice(0, max)
}

/** Which learning language a remembered word belongs to. */
export const isChineseWord = ({ id, word }: RecentWord): boolean =>
  id >= 1_000_000_000 || (id < 0 && /\p{Script=Han}/u.test(word))

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

export function loadRecent(storage: Storage): RecentWord[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(RECENT_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (w): w is RecentWord =>
        typeof w === 'object' &&
        w !== null &&
        typeof (w as RecentWord).id === 'number' &&
        typeof (w as RecentWord).word === 'string',
    )
  } catch {
    return []
  }
}

export function saveRecent(storage: Storage, list: RecentWord[]): void {
  storage.setItem(RECENT_KEY, JSON.stringify(list))
}

export const formatIpa = (ipa: string): string => `/${ipa}/`

/** Groups senses by part of speech, in order of first appearance. */
export function groupSenses(senses: DictionaryWord['senses']) {
  const groups: { pos: string; senses: DictionaryWord['senses'] }[] = []
  for (const sense of senses) {
    const group = groups.find((g) => g.pos === sense.pos)
    if (group) group.senses.push(sense)
    else groups.push({ pos: sense.pos, senses: [sense] })
  }
  return groups
}

export type WordSense = DictionaryWord['senses'][number]
export type RelatedItem = WordSense['synonyms'][number] & { indirect?: boolean }

/** Unique related words across all senses, in order of first appearance; a direct hit beats an indirect one. */
export function mergeRelated(senses: WordSense[], kind: 'synonyms' | 'antonyms'): RelatedItem[] {
  const byWord = new Map<string, RelatedItem>()
  for (const sense of senses)
    for (const item of sense[kind] as RelatedItem[]) {
      const known = byWord.get(item.word)
      if (!known) byWord.set(item.word, item)
      else if (known.indirect && !item.indirect) byWord.set(item.word, item)
    }
  return [...byWord.values()]
}
