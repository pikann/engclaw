import {
  firstPronunciation,
  primaryDefinition,
  randomDefinitions,
  type SqlDb,
} from '@engclaw/dictionary'
import type { DeckCard, DeckQuizQuestion } from '@engclaw/ipc-contract'

const OPTIONS = 4

export type QuizCard = Pick<DeckCard, 'id' | 'text' | 'kind' | 'language' | 'meaning' | 'ipa'>

const shuffle = <T>(items: T[], rng: () => number): T[] => {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

const isEnglishWord = (c: QuizCard): boolean => c.kind === 'word' && c.language === 'en'

/** Other cards' meanings: from `near` (the same set) first, then from `far` (the other sets). */
function meaningDistractors(
  card: QuizCard,
  answer: string,
  near: QuizCard[],
  far: QuizCard[],
  rng: () => number,
): string[] {
  const picked: string[] = []
  const seen = new Set([answer.toLowerCase()])
  for (const pool of [near, far])
    for (const other of shuffle(pool, rng)) {
      if (picked.length >= OPTIONS - 1) return picked
      const m = other.meaning?.trim()
      if (other.id === card.id || !m || seen.has(m.toLowerCase())) continue
      seen.add(m.toLowerCase())
      picked.push(m)
    }
  return picked
}

/**
 * Meaning multiple choice for up to `count` of `cards`. English words ask for their dictionary
 * definition with dictionary distractors; phrases, idioms and other cards ask for their stored
 * meaning, with distractors from the other `cards` (the same set) and then from `pool` (the whole
 * deck). Cards with no meaning, or no possible distractor, are skipped.
 */
export function buildQuiz(
  db: SqlDb,
  cards: QuizCard[],
  count: number,
  rng: () => number = Math.random,
  pool: QuizCard[] = cards,
): DeckQuizQuestion[] {
  const questions: DeckQuizQuestion[] = []
  const inSet = new Set(cards.map((c) => c.id))
  const others = pool.filter((c) => !inSet.has(c.id))
  for (const card of shuffle(cards, rng)) {
    if (questions.length >= count) break
    const english = isEnglishWord(card)
    const definition = english ? primaryDefinition(db, card.text) : null
    let answer: string
    let distractors: string[]
    if (definition) {
      answer = definition
      distractors = randomDefinitions(db, card.text, definition, OPTIONS - 1)
    } else {
      const meaning = card.meaning?.trim()
      if (!meaning) continue
      answer = meaning
      distractors = meaningDistractors(card, meaning, cards, others, rng)
    }
    if (distractors.length === 0) continue
    const options = shuffle([answer, ...distractors], rng)
    questions.push({
      cardId: card.id,
      word: card.text,
      ipa: (english ? firstPronunciation(db, card.text) : null) ?? card.ipa,
      options,
      answer: options.indexOf(answer),
    })
  }
  return questions
}
