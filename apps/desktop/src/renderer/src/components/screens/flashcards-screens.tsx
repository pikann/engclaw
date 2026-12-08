import type { DeckCard, DeckSet, DeckStats } from '@engclaw/ipc-contract'
import type { DeckApi } from '@/components/flashcards/deck-api'

const DAY = 86_400_000
const TODAY = Math.floor(Date.now() / DAY)

const set = (id: number, name: string, extra: Partial<DeckSet> = {}): DeckSet => ({
  id,
  name,
  description: '',
  source: 'manual',
  isDefault: false,
  createdAt: 0,
  updatedAt: 0,
  cards: 0,
  due: 0,
  fresh: 0,
  mature: 0,
  ...extra,
})

const card = (
  id: number,
  text: string,
  kind: DeckCard['kind'],
  setIds: number[],
  extra: Partial<DeckCard> = {},
): DeckCard => ({
  id,
  text,
  kind,
  language: 'en',
  meaning: null,
  note: null,
  ipa: null,
  examples: [],
  setIds,
  ease: 2.5,
  interval: 0,
  repetitions: 0,
  lapses: 0,
  due: TODAY,
  addedAt: id,
  lastReviewedAt: null,
  ...extra,
})

export type FlashcardsScreenState = 'sets' | 'empty' | 'emptySet'

/** Sample deck for the gallery: a default set, a travel set and an AI-made interview set. */
function sample(state: FlashcardsScreenState): { sets: DeckSet[]; cards: DeckCard[] } {
  if (state === 'empty') return { sets: [set(1, 'My words', { isDefault: true })], cards: [] }
  const cards: DeckCard[] = [
    card(1, 'break the ice', 'idiom', [2], {
      meaning: 'to start a conversation and make people feel relaxed',
      ipa: 'breɪk ðə aɪs',
      note: 'Informal; used about meeting new people.',
      examples: [
        {
          text: 'He told a joke to break the ice at the start of the interview.',
          translation: null,
          source: 'user',
        },
        {
          text: 'A quick game broke the ice on the first day.',
          translation: 'Một trò chơi nhanh đã giúp mọi người bớt ngại trong ngày đầu.',
          note: 'Common in the past tense: "broke the ice".',
          highlight: 'broke the ice',
          source: 'ai',
        },
      ],
    }),
    card(2, 'check in', 'phrase', [2], {
      meaning: 'to register on arrival at a hotel or airport',
      interval: 25,
      lastReviewedAt: Date.now() - DAY,
    }),
    card(3, 'on a tight budget', 'phrase', [2], { meaning: 'with little money to spend' }),
    card(4, 'accelerate', 'word', [1], { meaning: 'to go faster' }),
    card(5, 'walk me through', 'phrase', [3], {
      meaning: 'to explain something step by step',
    }),
  ]
  const of = (id: number) => cards.filter((c) => c.setIds.includes(id))
  const sets = [
    set(1, 'My words', { isDefault: true, cards: of(1).length, fresh: 1 }),
    set(2, 'Travel', { cards: of(2).length, fresh: 2, due: 0, mature: 1 }),
    set(3, 'IT job interview', {
      source: 'ai',
      description: 'Phrases for a software developer interview',
      cards: state === 'emptySet' ? 0 : of(3).length,
      fresh: 1,
    }),
  ]
  return { sets, cards: state === 'emptySet' ? cards.filter((c) => c.id !== 5) : cards }
}

const stats = (cards: DeckCard[]): DeckStats => ({
  total: cards.length,
  dueToday: 0,
  newCards: cards.filter((c) => c.lastReviewedAt === null).length,
  learning: 0,
  mature: cards.filter((c) => c.interval >= 21).length,
  retention: cards.length ? 0.86 : null,
  streak: cards.length ? 4 : 0,
  heatmap: Array.from({ length: 30 }, (_, i) => ({
    day: TODAY - 29 + i,
    count: cards.length ? [0, 2, 5, 1, 0, 3][i % 6]! : 0,
  })),
  quizAccuracy: cards.length ? 0.7 : null,
  roots: [],
})

/** An in-memory deck API for the gallery: reads sample data, writes nothing that lasts. */
export function fakeDeckApi(state: FlashcardsScreenState): DeckApi {
  const { sets, cards } = sample(state)
  const inSet = (setId?: number) =>
    setId === undefined ? cards : cards.filter((c) => c.setIds.includes(setId))
  const ok = <T,>(value: T) => Promise.resolve(value)
  return {
    add: () => ok({ added: 1, skipped: 0 }),
    remove: () => ok(true),
    has: () => ok([]),
    next: (req) => {
      const first = inSet(req?.setId).find((c) => c.lastReviewedAt === null)
      return ok(first ? { card: first, entry: null, remaining: { new: 2, due: 0 } } : null)
    },
    review: (req) => ok(cards.find((c) => c.id === req.id)!),
    stats: (req) => ok(stats(inSet(req?.setId))),
    quiz: () => ok([]),
    quizAnswer: () => ok(null),
    export: () => ok({ status: 'cancelled' }),
    import: () => ok({ status: 'cancelled' }),
    exportSet: () => ok({ status: 'cancelled' }),
    openImport: () => ok({ status: 'cancelled' }),
    saveImport: (req) => ok({ set: set(99, req.name), created: 0, linked: 0 }),
    sets: () => ok(sets),
    createSet: (req) => ok(set(99, req.name)),
    updateSet: (req) => ok({ ...sets.find((s) => s.id === req.id)!, name: req.name }),
    setOrphans: () => ok(1),
    deleteSet: () => ok({ deleted: 0, moved: 0 }),
    cards: (req) => ok(inSet(req?.setId)),
    moveCards: () => ok(0),
    copyCards: () => ok(0),
    removeCard: () => ok('removed'),
    addCard: (req) => ok({ card: card(98, req.text, req.kind, [1]), created: true }),
    updateCard: (req) => ok(cards.find((c) => c.id === req.id)!),
    findCard: () => ok(null),
    generateExamples: (req) => {
      const found = cards.find((c) => c.id === req.cardId)
      return ok(found ? { ok: true, card: found } : { ok: false, code: 'NOT_FOUND' })
    },
    cancelExamples: () => ok(null),
    generateSet: () =>
      ok({
        ok: true,
        name: 'IT job interview',
        description: 'Phrases for a software developer interview',
        items: [
          {
            text: 'walk me through',
            kind: 'phrase',
            meaning: 'to explain something step by step',
            example: 'Can you walk me through your last project?',
            exampleTranslation: null,
          },
        ],
      }),
    cancelGenerateSet: () => ok(null),
    gameProgress: () =>
      ok([
        {
          cardId: 1,
          stars: 2,
          avgScore: 84,
          bestScore: 92,
          attempts: 6,
          firstPassedAt: 0,
          lastPassedAt: 0,
        },
      ]),
    recordGame: (req) =>
      ok({
        progress: {
          cardId: req.cardId,
          stars: req.stars,
          avgScore: req.avgScore,
          bestScore: req.bestScore,
          attempts: req.attempts,
          firstPassedAt: 0,
          lastPassedAt: 0,
        },
        previous: null,
        improved: true,
        reviewed: false,
      }),
    createSetFromItems: (req) =>
      ok({ set: set(97, req.name, { source: 'ai' }), created: 1, linked: 0 }),
  }
}
