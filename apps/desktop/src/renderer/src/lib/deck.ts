import type {
  DeckCard,
  DeckCardKind,
  DeckGrade,
  DeckQuizQuestion,
  DeckSet,
} from '@engclaw/ipc-contract'

export const GRADE_KEYS: Record<string, DeckGrade> = {
  '1': 'again',
  '2': 'hard',
  '3': 'good',
  '4': 'easy',
}

/** 0 for no reviews, then 1..4 scaled against the busiest day. */
export function heatLevel(count: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || max <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) as 1 | 2 | 3 | 4
}

export const percent = (value: number | null): string =>
  value === null ? '' : `${Math.round(value * 100)}%`

export interface QuizState {
  questions: DeckQuizQuestion[]
  index: number
  picked: number | null
  score: number
}

export const startQuiz = (questions: DeckQuizQuestion[]): QuizState => ({
  questions,
  index: 0,
  picked: null,
  score: 0,
})

export const quizDone = (s: QuizState): boolean => s.index >= s.questions.length

/** Records an answer once per question; later picks on the same question are ignored. */
export function pickAnswer(s: QuizState, option: number): QuizState {
  const q = s.questions[s.index]
  if (!q || s.picked !== null) return s
  return { ...s, picked: option, score: s.score + (option === q.answer ? 1 : 0) }
}

export const nextQuestion = (s: QuizState): QuizState =>
  s.picked === null ? s : { ...s, index: s.index + 1, picked: null }

/** The set the "Add to deck" button uses; the default set when nothing was picked yet. */
export const LAST_SET_KEY = 'engclaw.deck.lastSet'

export function loadLastSet(storage: Pick<Storage, 'getItem'>, sets: DeckSet[]): DeckSet | null {
  const id = Number(storage.getItem(LAST_SET_KEY))
  return sets.find((s) => s.id === id) ?? sets.find((s) => s.isDefault) ?? sets[0] ?? null
}

export const saveLastSet = (storage: Pick<Storage, 'setItem'>, id: number): void =>
  storage.setItem(LAST_SET_KEY, String(id))

/** The stored name of the default set until the user renames it. */
export const DEFAULT_SET_NAME = 'My words'

/** A set's name for display: the default set's built-in name is translated. */
export const setName = (set: Pick<DeckSet, 'name' | 'isDefault'>, defaultName: string): string =>
  set.isDefault && set.name === DEFAULT_SET_NAME ? defaultName : set.name

/** Share of a set's cards that are mature, or null for an empty set. */
export const setMastery = (set: Pick<DeckSet, 'cards' | 'mature'>): number | null =>
  set.cards === 0 ? null : set.mature / set.cards

export type KindFilter = DeckCardKind | 'all'

/** Cards matching a search (text, meaning or note, ignoring case) and a kind. */
export function filterCards<T extends Pick<DeckCard, 'text' | 'kind' | 'meaning' | 'note'>>(
  cards: T[],
  query: string,
  kind: KindFilter,
): T[] {
  const q = query.trim().toLocaleLowerCase()
  return cards.filter(
    (c) =>
      (kind === 'all' || c.kind === kind) &&
      (!q || [c.text, c.meaning, c.note].some((f) => f?.toLocaleLowerCase().includes(q))),
  )
}

/** Word for a single word, phrase for more; the user can still pick idiom. */
export const suggestKind = (text: string): DeckCardKind =>
  text.trim().split(/\s+/u).filter(Boolean).length > 1 ? 'phrase' : 'word'

/** Card text as the deck stores it: trimmed, runs of spaces collapsed, case kept. */
export const normalizeCardText = (text: string): string => text.trim().replace(/\s+/gu, ' ')

/**
 * An example sentence split around the words that use the card: the ones the example names,
 * else the card text in any case. Nothing is marked when neither is there.
 */
export function exampleParts(
  text: string,
  highlight: string | undefined,
  cardText: string,
): { text: string; mark: boolean }[] {
  let start = highlight ? text.indexOf(highlight) : -1
  let length = highlight?.length ?? 0
  if (start < 0) {
    start = text.toLocaleLowerCase().indexOf(cardText.toLocaleLowerCase())
    length = cardText.length
  }
  if (start < 0 || length === 0) return [{ text, mark: false }]
  return [
    { text: text.slice(0, start), mark: false },
    { text: text.slice(start, start + length), mark: true },
    { text: text.slice(start + length), mark: false },
  ].filter((p) => p.text)
}
