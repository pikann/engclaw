import { describe, expect, it } from 'vitest'
import {
  exampleParts,
  filterCards,
  heatLevel,
  loadLastSet,
  normalizeCardText,
  nextQuestion,
  percent,
  pickAnswer,
  quizDone,
  saveLastSet,
  setMastery,
  setName,
  startQuiz,
  suggestKind,
} from './deck'

const q = (answer: number) => ({
  cardId: 1,
  word: 'w',
  ipa: null,
  options: ['a', 'b', 'c'],
  answer,
})

describe('heatLevel', () => {
  it('is 0 without reviews and scales to 4 at the busiest day', () => {
    expect(heatLevel(0, 10)).toBe(0)
    expect(heatLevel(1, 10)).toBe(1)
    expect(heatLevel(5, 10)).toBe(2)
    expect(heatLevel(10, 10)).toBe(4)
    expect(heatLevel(3, 0)).toBe(0)
  })
})

describe('percent', () => {
  it('rounds and tolerates null', () => {
    expect(percent(0.666)).toBe('67%')
    expect(percent(null)).toBe('')
  })
})

describe('quiz state', () => {
  it('scores correct picks, ignores a second pick, and finishes after the last question', () => {
    let s = startQuiz([q(1), q(0)])
    s = pickAnswer(s, 1)
    expect(s.score).toBe(1)
    s = pickAnswer(s, 0)
    expect(s).toMatchObject({ picked: 1, score: 1 })
    s = nextQuestion(s)
    expect(s).toMatchObject({ index: 1, picked: null })
    s = pickAnswer(s, 2)
    expect(s.score).toBe(1)
    expect(quizDone(s)).toBe(false)
    expect(quizDone(nextQuestion(s))).toBe(true)
  })

  it('cannot advance before answering', () => {
    const s = startQuiz([q(0)])
    expect(nextQuestion(s)).toBe(s)
  })
})

const set = (id: number, isDefault = false, name = `Set ${id}`) => ({
  id,
  name,
  isDefault,
  description: '',
  source: 'manual' as const,
  createdAt: 0,
  updatedAt: 0,
  cards: 4,
  due: 0,
  fresh: 0,
  mature: 1,
})

describe('sets', () => {
  it('remembers the last used set, falling back to the default one', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    }
    const sets = [set(1, true), set(2)]
    expect(loadLastSet(storage, sets)?.id).toBe(1)
    saveLastSet(storage, 2)
    expect(loadLastSet(storage, sets)?.id).toBe(2)
    expect(loadLastSet(storage, [set(1, true)])?.id).toBe(1)
    expect(loadLastSet(storage, [])).toBeNull()
  })

  it('translates the default set name until it is renamed', () => {
    expect(setName(set(1, true, 'My words'), 'Mis palabras')).toBe('Mis palabras')
    expect(setName(set(1, true, 'Daily'), 'Mis palabras')).toBe('Daily')
    expect(setName(set(2, false, 'My words'), 'Mis palabras')).toBe('My words')
  })

  it('computes mastery', () => {
    expect(setMastery(set(1))).toBe(0.25)
    expect(setMastery({ cards: 0, mature: 0 })).toBeNull()
  })
})

describe('filterCards', () => {
  const cards = [
    { text: 'Break the ice', kind: 'idiom' as const, meaning: 'start talking', note: null },
    { text: 'check in', kind: 'phrase' as const, meaning: null, note: 'Hotel' },
    { text: 'water', kind: 'word' as const, meaning: null, note: null },
  ]
  it('matches text, meaning or note, ignoring case, within a kind', () => {
    expect(filterCards(cards, '', 'all')).toHaveLength(3)
    expect(filterCards(cards, 'ICE', 'all').map((c) => c.text)).toEqual(['Break the ice'])
    expect(filterCards(cards, 'talk', 'all')).toHaveLength(1)
    expect(filterCards(cards, 'hotel', 'all')).toHaveLength(1)
    expect(filterCards(cards, '', 'word').map((c) => c.text)).toEqual(['water'])
    expect(filterCards(cards, 'ice', 'phrase')).toEqual([])
  })
})

describe('card text', () => {
  it('suggests a kind from the word count and normalizes spaces', () => {
    expect(suggestKind(' water ')).toBe('word')
    expect(suggestKind('check   in')).toBe('phrase')
    expect(normalizeCardText('  New   York\tminute ')).toBe('New York minute')
  })
})

describe('example highlight', () => {
  it('marks the words the example names, else the card text in any case, else nothing', () => {
    expect(exampleParts('A game broke the ice.', 'broke the ice', 'break the ice')).toEqual([
      { text: 'A game ', mark: false },
      { text: 'broke the ice', mark: true },
      { text: '.', mark: false },
    ])
    expect(exampleParts('Break the ice first.', undefined, 'break the ice')).toEqual([
      { text: 'Break the ice', mark: true },
      { text: ' first.', mark: false },
    ])
    expect(exampleParts('Nothing here.', 'gone', 'ice')).toEqual([
      { text: 'Nothing here.', mark: false },
    ])
  })
})
