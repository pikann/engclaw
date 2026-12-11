import Database from 'better-sqlite3'
import { beforeEach, describe, expect, it } from 'vitest'
import { DeckStore } from './deck'
import { migrate } from './migrations'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const T0 = Date.UTC(2026, 2, 10, 12) // noon UTC; tz offset 0 in tests
const limits = { newPerDay: 2, reviewsPerDay: 2 }

let clock: number
let db: Database.Database
let deck: DeckStore
const open = (): DeckStore => new DeckStore(db, () => clock, 0)
/** The card id of a dictionary word. */
const id = (word: string): number => deck.cards().find((c) => c.text === word)!.id

beforeEach(() => {
  clock = T0
  db = new Database(':memory:')
  migrate(db)
  deck = open()
})

describe('deck membership', () => {
  it('adds words once, skipping ones already in the deck', () => {
    expect(deck.add(['inspect', 'spectator', 'inspect'])).toEqual({ added: 2, skipped: 0 })
    expect(deck.add(['inspect', 'prospect'])).toEqual({ added: 1, skipped: 1 })
    expect(deck.has(['spectator', 'nope', 'prospect'])).toEqual(['spectator', 'prospect'])
  })

  it('counts words already in the deck as added when they join another set', () => {
    deck.add(['inspect', 'spectator'])
    const travel = deck.createSet({ name: 'Travel' }).id
    expect(deck.add(['inspect', 'spectator', 'prospect'], travel)).toEqual({ added: 3, skipped: 0 })
    expect(deck.add(['inspect', 'prospect'], travel)).toEqual({ added: 0, skipped: 2 })
  })

  it('removes a word', () => {
    deck.add(['inspect'])
    expect(deck.remove('inspect')).toBe(true)
    expect(deck.remove('inspect')).toBe(false)
    expect(deck.cards()).toEqual([])
  })
})

describe('studying', () => {
  it('offers new cards up to the daily limit, then nothing until tomorrow', () => {
    deck.add(['a', 'b', 'c'])
    expect(deck.remaining(limits)).toEqual({ new: 2, due: 0 })
    deck.review(deck.next(limits)!.id, 'good')
    deck.review(deck.next(limits)!.id, 'good')
    expect(deck.next(limits)).toBeNull()
    clock += DAY
    expect(deck.next(limits)?.text).toBeDefined()
  })

  it('persists the SM-2 result and shows a reviewed card again when it is due', () => {
    deck.add(['a'])
    const card = deck.review(id('a'), 'good')
    expect(card).toMatchObject({ repetitions: 1, interval: 1, lastReviewedAt: T0 })
    expect(deck.next(limits)).toBeNull()
    clock += DAY
    expect(open().next(limits)?.text).toBe('a')
    expect(open().cards()[0]).toMatchObject({ interval: 1, repetitions: 1 })
  })

  it('serves due reviews before new cards and respects the review limit', () => {
    deck.add(['a', 'b', 'c', 'd'])
    deck.review(id('a'), 'good')
    deck.review(id('b'), 'good')
    clock += DAY
    deck.add(['e'])
    expect(deck.next(limits)?.text).toBe('a')
    deck.review(id('a'), 'good')
    deck.review(id('b'), 'good')
    expect(deck.remaining(limits).due).toBe(0)
    expect(deck.next(limits)?.text).toBe('c') // new cards continue after the reviews
  })

  it('does not count a new card re-shown after Again as a review against the review limit', () => {
    deck.add(['a'])
    deck.review(id('a'), 'again')
    expect(deck.cards()[0]).toMatchObject({ interval: 1, lapses: 0 })
    clock += DAY
    expect(deck.remaining(limits)).toEqual({ new: 0, due: 1 })
  })

  it('a root drill only serves the given words and ignores daily limits', () => {
    deck.add(['a', 'b', 'c', 'd'])
    const drill = ['b', 'c', 'd']
    drill.forEach(() => deck.review(deck.next(limits, { words: drill })!.id, 'good'))
    expect(
      deck
        .cards()
        .filter((c) => c.lastReviewedAt !== null)
        .map((c) => c.text),
    ).toEqual(drill)
    expect(deck.next(limits, { words: ['a'] })?.text).toBe('a')
    expect(deck.next(limits, { words: ['zzz'] })).toBeNull()
  })

  it('rejects reviewing a card that is not in the deck', () => {
    expect(() => deck.review(999, 'good')).toThrow(/not in the deck/)
  })
})

describe('stats', () => {
  it('counts new, learning, mature and due cards', () => {
    deck.add(['new', 'learn', 'old'])
    deck.review(id('learn'), 'good')
    db.prepare(
      "UPDATE card SET interval = 30, repetitions = 4, last_reviewed_at = 1, due = ? WHERE text = 'old'",
    ).run(Math.floor(T0 / DAY) + 20)
    const s = deck.stats()
    expect(s).toMatchObject({ total: 3, newCards: 1, learning: 1, mature: 1, dueToday: 0 })
    clock += DAY
    expect(open().stats().dueToday).toBe(1)
  })

  it('computes retention, a 30-day heatmap and a streak that survives an empty today', () => {
    deck.add(['a', 'b'])
    deck.review(id('a'), 'good')
    deck.review(id('b'), 'again')
    clock += DAY
    open().review(id('a'), 'easy')
    clock += DAY // today has no reviews yet; streak runs through yesterday
    const s = open().stats()
    expect(s.retention).toBeCloseTo(2 / 3)
    expect(s.streak).toBe(2)
    expect(s.heatmap).toHaveLength(30)
    expect(s.heatmap.at(-1)!.count).toBe(0)
    expect(s.heatmap.at(-2)!.count).toBe(1)
    expect(s.heatmap.at(-3)!.count).toBe(2)
    clock += DAY
    expect(open().stats().streak).toBe(0)
  })

  it('reports null retention and accuracy before any activity', () => {
    expect(deck.stats()).toMatchObject({ retention: null, quizAccuracy: null, streak: 0 })
  })

  it('records quiz answers for accuracy without touching schedules', () => {
    deck.add(['a'])
    const before = deck.cards()
    deck.recordQuiz(id('a'), true)
    deck.recordQuiz(id('a'), false)
    deck.recordQuiz(id('a'), true)
    expect(deck.stats().quizAccuracy).toBeCloseTo(2 / 3)
    expect(deck.cards()).toEqual(before)
    expect(db.prepare('SELECT COUNT(*) AS n FROM review_log').get()).toEqual({ n: 0 })
  })

  it('lists mature words', () => {
    deck.add(['a', 'b'])
    db.prepare("UPDATE card SET interval = 21, last_reviewed_at = 1 WHERE text = 'a'").run()
    expect([...deck.matureWords()]).toEqual(['a'])
  })
})

describe('export / import', () => {
  const known = (w: string): boolean => w !== 'gone'

  it('round-trips cards, schedules and the review log', () => {
    deck.add(['a', 'b'])
    deck.review(id('a'), 'good')
    clock += DAY
    deck.review(id('a'), 'hard')
    const file = JSON.parse(JSON.stringify(deck.export()))
    const withoutIds = () => deck.cards().map((c) => ({ ...c, id: 0 }))
    const cards = withoutIds()
    const reviews = file.reviews

    deck.clear()
    expect(deck.cards()).toEqual([])
    expect(deck.import(file, known)).toEqual({ imported: 2, updated: 0, skipped: 0 })
    expect(withoutIds()).toEqual(cards)
    expect(deck.export().reviews).toEqual(reviews)
  })

  it('keeps reviews of two cards with the same text made at the same moment', () => {
    const word = deck.addCard({ text: 'break', kind: 'word', language: 'en' }).card
    const idiom = deck.addCard({ text: 'break', kind: 'idiom', language: 'en' }).card
    deck.review(word.id, 'good')
    deck.review(idiom.id, 'hard')
    const file = JSON.parse(JSON.stringify(deck.export()))
    expect(file.reviews).toHaveLength(2)
    deck.clear()
    deck.import(file, known)
    expect(deck.export().reviews).toHaveLength(2)
  })

  it('merges: the more recently reviewed card wins, local-only cards stay, nothing is deleted', () => {
    deck.add(['a', 'b'])
    deck.review(id('a'), 'good')
    const older = deck.export()
    clock += DAY
    deck.review(id('a'), 'good') // local is newer
    deck.add(['local'])
    const localA = deck.cards().find((c) => c.text === 'a')!

    expect(deck.import(older, known)).toEqual({ imported: 0, updated: 0, skipped: 0 })
    expect(deck.cards().find((c) => c.text === 'a')).toEqual(localA)
    expect(deck.has(['local'])).toEqual(['local'])

    const newer = {
      ...older,
      cards: older.cards.map((c) =>
        c.text === 'a' ? { ...c, lastReviewedAt: clock + DAY, interval: 99 } : c,
      ),
    }
    expect(deck.import(newer, known)).toMatchObject({ updated: 1 })
    expect(deck.cards().find((c) => c.text === 'a')!.interval).toBe(99)
  })

  it('skips words missing from the dictionary and their reviews', () => {
    deck.add(['gone', 'a'])
    deck.review(id('gone'), 'good')
    const file = deck.export()
    deck.clear()
    expect(deck.import(file, known)).toEqual({ imported: 1, updated: 0, skipped: 1 })
    expect(deck.has(['gone', 'a'])).toEqual(['a'])
    expect(deck.export().reviews).toEqual([])
  })

  it('importing the same file twice does not duplicate the review log', () => {
    deck.add(['a'])
    deck.review(id('a'), 'good')
    const file = deck.export()
    deck.import(file, known)
    deck.import(file, known)
    expect(deck.export().reviews).toHaveLength(1)
  })

  it('rejects unknown versions and malformed files without changing data', () => {
    deck.add(['a'])
    const before = deck.export()
    for (const bad of [
      { ...before, version: 3 },
      { ...before, format: 'other' },
      null,
      'x',
      { cards: [{}] },
    ])
      expect(() => deck.import(bad, known)).toThrow()
    expect(deck.export()).toEqual(before)
  })
})

describe('sets', () => {
  const card = (text: string, setId?: number, kind: 'word' | 'phrase' | 'idiom' = 'phrase') =>
    deck.addCard({ text, kind, language: 'en', setId }).card

  it('starts with the default set, which holds dictionary words', () => {
    deck.add(['a'])
    const [mine] = deck.sets()
    expect(deck.sets()).toHaveLength(1)
    expect(mine).toMatchObject({ name: 'My words', isDefault: true, cards: 1, fresh: 1, due: 0 })
    expect(deck.cards()[0]!.setIds).toEqual([mine!.id])
  })

  it('creates, renames and lists sets with their counts', () => {
    const travel = deck.createSet({ name: '  Travel ', description: 'trips' })
    expect(travel).toMatchObject({ name: 'Travel', description: 'trips', source: 'manual' })
    card('check in', travel.id)
    clock += HOUR
    expect(deck.renameSet(travel.id, 'Trips')).toMatchObject({
      name: 'Trips',
      description: 'trips',
      cards: 1,
      updatedAt: clock,
    })
    expect(deck.sets().map((s) => s.name)).toEqual(['My words', 'Trips'])
    expect(() => deck.createSet({ name: ' ' })).toThrow(/name/)
    expect(() => deck.renameSet(999, 'x')).toThrow(/does not exist/)
  })

  it('adds to and removes from sets, sharing one review state', () => {
    const a = deck.createSet({ name: 'A' })
    const b = deck.createSet({ name: 'B' })
    const c = card('break the ice', a.id, 'idiom')
    expect(deck.addToSet([c.id, c.id], b.id)).toBe(1)
    expect(deck.addToSet([c.id], b.id)).toBe(0)
    deck.review(c.id, 'good')
    expect(deck.cards(b.id)[0]).toMatchObject({ id: c.id, repetitions: 1 })
    expect(deck.removeFromSet(c.id, a.id)).toBe('removed')
    expect(deck.removeFromSet(c.id, a.id)).toBe('absent')
    expect(deck.cards(a.id)).toEqual([])
  })

  it('asks before removing a card from its last set, and deletes it when told to', () => {
    const c = card('by the way')
    const set = deck.defaultSetId()
    expect(deck.removeFromSet(c.id, set)).toBe('last')
    expect(deck.card(c.id)).not.toBeNull()
    expect(deck.removeFromSet(c.id, set, { deleteIfLast: true })).toBe('deleted')
    expect(deck.card(c.id)).toBeNull()
  })

  it('deleting a set keeps cards that are in another set', () => {
    const a = deck.createSet({ name: 'A' })
    const b = deck.createSet({ name: 'B' })
    const shared = card('shared', a.id)
    deck.addToSet([shared.id], b.id)
    const only = card('only here', a.id)
    expect(deck.orphansOf(a.id)).toBe(1)
    expect(deck.deleteSet(a.id, { deleteOrphans: true })).toEqual({ deleted: 1, moved: 0 })
    expect(deck.card(shared.id)!.setIds).toEqual([b.id])
    expect(deck.card(only.id)).toBeNull()
    expect(deck.sets().map((s) => s.name)).toEqual(['My words', 'B'])
  })

  it('deleting a set without deleting its cards moves them to the default set', () => {
    const a = deck.createSet({ name: 'A' })
    const c = card('keep me', a.id)
    expect(deck.deleteSet(a.id, { deleteOrphans: false })).toEqual({ deleted: 0, moved: 1 })
    expect(deck.card(c.id)!.setIds).toEqual([deck.defaultSetId()])
  })

  it('refuses to delete the default set', () => {
    expect(() => deck.deleteSet(deck.defaultSetId(), { deleteOrphans: true })).toThrow(/default/)
  })

  it('moves cards between sets', () => {
    const a = deck.createSet({ name: 'A' })
    const b = deck.createSet({ name: 'B' })
    const c = card('x', a.id)
    expect(deck.moveCards([c.id], a.id, b.id)).toBe(1)
    expect(deck.moveCards([c.id], a.id, b.id)).toBe(0)
    expect(deck.card(c.id)!.setIds).toEqual([b.id])
  })

  it('moving without a source set leaves the cards in the target alone', () => {
    const a = deck.createSet({ name: 'A' })
    const b = deck.createSet({ name: 'B' })
    const c = deck.createSet({ name: 'C' })
    const both = card('both', a.id)
    deck.addToSet([both.id], b.id)
    const joined = card('joined', a.id)
    deck.addToSet([joined.id], c.id)
    const there = card('there', c.id)
    expect(deck.moveCards([both.id, joined.id, there.id, 9999], undefined, c.id)).toBe(2)
    for (const x of [both, joined, there]) expect(deck.card(x.id)!.setIds).toEqual([c.id])
    expect(deck.sets().find((s) => s.id === c.id)!.cards).toBe(3)
  })
})

describe('cards', () => {
  it('adds a phrase with its own content, reusing an existing card', () => {
    const set = deck.createSet({ name: 'Idioms' })
    const first = deck.addCard({
      text: ' spill the beans ',
      kind: 'idiom',
      language: 'en',
      meaning: 'reveal a secret',
      examples: [{ text: 'He spilled the beans.', translation: null }],
      setId: set.id,
    })
    expect(first.created).toBe(true)
    expect(first.card).toMatchObject({
      text: 'spill the beans',
      kind: 'idiom',
      meaning: 'reveal a secret',
      note: null,
      examples: [{ text: 'He spilled the beans.', translation: null }],
      setIds: [set.id],
    })
    const again = deck.addCard({
      text: 'spill the beans',
      kind: 'idiom',
      language: 'en',
      note: 'informal',
    })
    expect(again.created).toBe(false)
    expect(again.card).toMatchObject({
      id: first.card.id,
      meaning: 'reveal a secret',
      note: 'informal',
      setIds: [deck.defaultSetId(), set.id].sort((x, y) => x - y),
    })
    // The same text as a different kind or language is another card.
    expect(deck.addCard({ text: 'spill the beans', kind: 'phrase', language: 'en' }).created).toBe(
      true,
    )
    expect(deck.addCard({ text: 'spill the beans', kind: 'idiom', language: 'vi' }).created).toBe(
      true,
    )
    expect(() => deck.addCard({ text: ' ', kind: 'phrase', language: 'en' })).toThrow(/text/)
  })

  it('updates a card and refuses a duplicate', () => {
    const { card } = deck.addCard({ text: 'look up', kind: 'phrase', language: 'en' })
    deck.addCard({ text: 'look into', kind: 'phrase', language: 'en' })
    expect(
      deck.updateCard(card.id, {
        meaning: ' search ',
        note: '',
        examples: [{ text: 'x', translation: 'y' }],
      }),
    ).toMatchObject({ meaning: 'search', note: null, examples: [{ text: 'x', translation: 'y' }] })
    expect(deck.updateCard(card.id, { text: 'look over' }).text).toBe('look over')
    expect(() => deck.updateCard(card.id, { text: 'look into' })).toThrow(/already/)
    expect(() => deck.updateCard(999, { note: 'x' })).toThrow(/not in the deck/)
  })

  it('deletes a card but keeps its history in the deck-wide stats', () => {
    const { card } = deck.addCard({ text: 'on the go', kind: 'phrase', language: 'en' })
    deck.review(card.id, 'good')
    expect(deck.deleteCard(card.id)).toBe(true)
    expect(deck.deleteCard(card.id)).toBe(false)
    expect(deck.stats().retention).toBe(1)
  })

  it('has() and remove() only see English dictionary words', () => {
    deck.addCard({ text: 'run', kind: 'phrase', language: 'en' })
    expect(deck.has(['run'])).toEqual([])
    expect(deck.remove('run')).toBe(false)
  })
})

describe('studying a set', () => {
  it('limits are one budget across sets; a set drill ignores them', () => {
    const a = deck.createSet({ name: 'A' })
    const b = deck.createSet({ name: 'B' })
    deck.add(['a1', 'a2'], a.id)
    deck.add(['b1', 'b2'], b.id)
    deck.review(deck.next(limits, { setId: a.id })!.id, 'good')
    deck.review(deck.next(limits, { setId: b.id })!.id, 'good')
    // Two new cards per day across every set.
    expect(deck.next(limits, { setId: a.id })).toBeNull()
    expect(deck.remaining(limits, { setId: b.id })).toEqual({ new: 0, due: 0 })
    const drill = deck.next(limits, { setId: a.id, drill: true })
    expect(drill?.text).toBe('a2')
    expect(deck.remaining(limits, { setId: a.id, drill: true })).toEqual({ new: 1, due: 0 })
  })

  it('stats and quiz accuracy per set', () => {
    const a = deck.createSet({ name: 'A' })
    deck.add(['x'], a.id)
    deck.add(['y'])
    deck.review(id('x'), 'good')
    deck.review(id('y'), 'again')
    deck.recordQuiz(id('y'), false)
    expect(deck.stats(a.id)).toMatchObject({ total: 1, retention: 1, quizAccuracy: null })
    expect(deck.stats()).toMatchObject({ total: 2, retention: 0.5, quizAccuracy: 0 })
  })
})

describe('export / import with sets', () => {
  const known = (): boolean => true

  it('round-trips sets, phrase cards and memberships', () => {
    const travel = deck.createSet({ name: 'Travel', source: 'ai' })
    const { card } = deck.addCard({
      text: 'check in',
      kind: 'phrase',
      language: 'en',
      meaning: 'register at a hotel',
      setId: travel.id,
    })
    deck.addToSet([card.id], deck.defaultSetId())
    deck.review(card.id, 'good')
    const file = JSON.parse(JSON.stringify(deck.export()))
    deck.clear()
    expect(deck.import(file, known)).toEqual({ imported: 1, updated: 0, skipped: 0 })
    const sets = deck.sets()
    expect(sets.map((s) => [s.name, s.source, s.cards])).toEqual([
      ['My words', 'manual', 1],
      ['Travel', 'ai', 1],
    ])
    expect(deck.cards()[0]).toMatchObject({
      text: 'check in',
      meaning: 'register at a hotel',
      repetitions: 1,
    })
    expect(deck.export().reviews).toEqual(file.reviews)
  })

  it('imports a v1 file into the default set', () => {
    const v1 = {
      format: 'engclaw-learning',
      version: 1,
      exportedAt: 1,
      cards: [
        {
          word: 'water',
          ease: 2.5,
          interval: 6,
          repetitions: 2,
          lapses: 0,
          due: 5,
          addedAt: 1,
          lastReviewedAt: 2,
        },
      ],
      reviews: [{ word: 'water', reviewedAt: 2, grade: 4, prevInterval: 1, isNew: false }],
    }
    expect(deck.import(v1, known)).toEqual({ imported: 1, updated: 0, skipped: 0 })
    expect(deck.cards()).toMatchObject([
      { text: 'water', kind: 'word', language: 'en', interval: 6, setIds: [deck.defaultSetId()] },
    ])
    expect(deck.export().reviews).toMatchObject([{ text: 'water', reviewedAt: 2 }])
  })

  it('matches sets by name instead of duplicating them', () => {
    const travel = deck.createSet({ name: 'Travel' })
    deck.addCard({ text: 'a', kind: 'phrase', language: 'en', setId: travel.id })
    const file = deck.export()
    deck.import(file, known)
    expect(deck.sets().map((s) => s.name)).toEqual(['My words', 'Travel'])
  })
})

describe('card text', () => {
  it('collapses spaces but keeps case, and finds cards by normalized text in any case', () => {
    const { card } = deck.addCard({ text: '  New   York  minute ', kind: 'idiom', language: 'en' })
    expect(card.text).toBe('New York minute')
    expect(deck.findCard('New York\tminute', 'idiom', 'en')?.id).toBe(card.id)
    expect(deck.findCard('new york minute', 'idiom', 'en')?.id).toBe(card.id)
    const again = deck.addCard({ text: 'NEW YORK MINUTE', kind: 'idiom', language: 'en' })
    expect(again).toMatchObject({ created: false, card: { id: card.id, text: 'New York minute' } })
    expect(deck.findCard('New York minute', 'phrase', 'en')).toBeNull()
    expect(deck.updateCard(card.id, { text: ' New  York   minute!' }).text).toBe('New York minute!')
  })
})

describe('a set made by AI', () => {
  it('creates the set with its cards at once, linking cards the deck already has', () => {
    const { card: known } = deck.addCard({ text: 'Break the ice', kind: 'idiom', language: 'en' })
    const { set, created, linked } = deck.createSetWithCards(
      { name: 'Interview', description: 'For a developer job', source: 'ai' },
      [
        {
          text: 'break the ice',
          kind: 'idiom',
          language: 'en',
          meaning: 'to start a conversation',
        },
        {
          text: 'walk me through',
          kind: 'phrase',
          language: 'en',
          meaning: 'explain step by step',
          examples: [{ text: 'Walk me through your project.', translation: null, source: 'ai' }],
        },
      ],
    )
    expect(set).toMatchObject({ name: 'Interview', source: 'ai', cards: 2 })
    expect({ created, linked }).toEqual({ created: 1, linked: 1 })
    expect(deck.card(known.id)!.setIds).toContain(set.id)
    expect(deck.cards(set.id).find((c) => c.kind === 'phrase')!.examples).toHaveLength(1)
  })

  it('saves nothing when a card cannot be added', () => {
    const before = deck.sets().length
    expect(() =>
      deck.createSetWithCards({ name: 'Broken', source: 'ai' }, [
        { text: 'fine', kind: 'word', language: 'en' },
        { text: '   ', kind: 'word', language: 'en' },
      ]),
    ).toThrow()
    expect(deck.sets()).toHaveLength(before)
    expect(deck.findCard('fine', 'word', 'en')).toBeNull()
  })
})

describe('the game for a set', () => {
  const run = (stars: 1 | 2 | 3, avgScore: number) => ({
    stars,
    avgScore,
    bestScore: avgScore + 5,
    attempts: 6,
  })

  it('keeps the best result per card and set, and says whether a run beat it', () => {
    const travel = deck.createSet({ name: 'Travel' }).id
    const { card } = deck.addCard({
      text: 'check in',
      kind: 'phrase',
      language: 'en',
      setId: travel,
    })
    expect(deck.gameProgress(travel)).toEqual([])
    const first = deck.recordGame(travel, card.id, run(2, 80))
    expect(first).toMatchObject({
      previous: null,
      improved: true,
      progress: { cardId: card.id, stars: 2 },
    })
    clock += HOUR
    const worse = deck.recordGame(travel, card.id, run(1, 60))
    expect(worse).toMatchObject({ improved: false, progress: { stars: 2, avgScore: 80 } })
    expect(deck.gameProgress(travel)).toEqual([worse.progress])
    // Another set keeps its own record.
    expect(deck.gameProgress(deck.defaultSetId())).toEqual([])
  })

  it('forgets a card’s record when it leaves the set or is deleted, and on clear', () => {
    const travel = deck.createSet({ name: 'Travel' }).id
    const a = deck.addCard({ text: 'check in', kind: 'phrase', language: 'en', setId: travel }).card
    const b = deck.addCard({
      text: 'check out',
      kind: 'phrase',
      language: 'en',
      setId: travel,
    }).card
    deck.addToSet([a.id], deck.defaultSetId())
    deck.recordGame(travel, a.id, run(3, 95))
    deck.recordGame(travel, b.id, run(3, 95))
    deck.removeFromSet(a.id, travel, { deleteIfLast: false })
    deck.deleteCard(b.id)
    expect(deck.gameProgress(travel)).toEqual([])
    deck.addToSet([a.id], travel)
    expect(deck.gameProgress(travel)).toEqual([])
    deck.recordGame(travel, a.id, run(3, 95))
    deck.clear()
    expect(db.prepare('SELECT COUNT(*) AS n FROM set_game_progress').get()).toEqual({ n: 0 })
  })

  it('refuses a card that is not in the set', () => {
    const travel = deck.createSet({ name: 'Travel' }).id
    const { card } = deck.addCard({ text: 'hello', kind: 'word', language: 'en' })
    expect(() => deck.recordGame(travel, card.id, run(1, 50))).toThrow()
  })
})

describe('sharing a set as a file (ENGC-279)', () => {
  const shared = [
    { text: 'break the ice', kind: 'idiom' as const, language: 'en', meaning: 'start talking' },
    { text: 'resilient', kind: 'word' as const, language: 'en', meaning: 'from the file' },
  ]

  it('imports into a new set; cards already there keep their content and progress', () => {
    const { card: mine } = deck.addCard({
      text: 'resilient',
      kind: 'word',
      language: 'en',
      meaning: 'mine',
    })
    const reviewed = deck.review(mine.id, 'good')
    expect(deck.importPreview(shared)).toEqual({ fresh: 1, existing: 1 })
    const { set, created, linked } = deck.importSet('Interview', shared)
    expect(set).toMatchObject({ name: 'Interview', source: 'manual', cards: 2 })
    expect({ created, linked }).toEqual({ created: 1, linked: 1 })
    const after = deck.card(mine.id)!
    expect(after.meaning).toBe('mine')
    expect(after).toMatchObject({
      ease: reviewed.ease,
      interval: reviewed.interval,
      repetitions: reviewed.repetitions,
      due: reviewed.due,
      lastReviewedAt: reviewed.lastReviewedAt,
    })
    expect(deck.findCard('break the ice', 'idiom', 'en')!.lastReviewedAt).toBeNull()
  })

  it('fills only empty fields of a card already there', () => {
    const { card } = deck.addCard({ text: 'resilient', kind: 'word', language: 'en' })
    deck.importSet('Words', shared)
    expect(deck.card(card.id)!.meaning).toBe('from the file')
  })

  it('numbers the name when a set already has it, ignoring case', () => {
    deck.createSet({ name: 'Interview' })
    expect(deck.importSet('interview', shared).set.name).toBe('interview (2)')
    expect(deck.importSet('Interview', shared).set.name).toBe('Interview (3)')
    expect(deck.importSet('My words', shared).set.name).toBe('My words (2)')
  })

  it('exports the default set like any other', () => {
    deck.add(['inspect'])
    expect(deck.cards(deck.defaultSetId()).map((c) => c.text)).toEqual(['inspect'])
  })
})

describe('importing many cards (ENGC-279 review)', () => {
  it('matches cards that differ only in case, also within one import', () => {
    deck.addCard({ text: 'Break the ice', kind: 'idiom', language: 'en' })
    const cards = [
      { text: 'break the ice', kind: 'idiom' as const, language: 'en' },
      { text: 'New one', kind: 'phrase' as const, language: 'en' },
      { text: 'new ONE', kind: 'phrase' as const, language: 'en' },
    ]
    expect(deck.importPreview(cards)).toEqual({ fresh: 2, existing: 1 })
    expect(deck.importSet('Batch', cards)).toMatchObject({ created: 1, linked: 2 })
    expect(
      deck
        .cards()
        .map((c) => c.text)
        .sort(),
    ).toEqual(['Break the ice', 'New one'])
  })

  it('previews and imports 5,000 cards into a deck of 5,000 quickly', () => {
    const phrases = (prefix: string) =>
      Array.from({ length: 5000 }, (_, i) => ({
        text: `${prefix} ${i}`,
        kind: 'phrase' as const,
        language: 'en',
      }))
    deck.importSet('Mine', phrases('mine'))
    const theirs = phrases('Theirs')
    const started = performance.now()
    expect(deck.importPreview(theirs)).toEqual({ fresh: 5000, existing: 0 })
    expect(deck.importSet('Theirs', theirs).created).toBe(5000)
    // A scan per card took tens of seconds here (5,000 x 10,000 rows); a lookup takes about a second. The bound is
    // loose because CI machines are several times slower than a laptop, and every insert also runs the sync triggers.
    expect(performance.now() - started).toBeLessThan(8000)
  }, 30_000)
})
