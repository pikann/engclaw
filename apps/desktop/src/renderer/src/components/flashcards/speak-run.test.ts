import { describe, expect, it } from 'vitest'
import {
  runSummary,
  speakable,
  speakRun,
  splitSpeakable,
  startRun,
  type SpeakAction,
} from '@/components/flashcards/speak-run'

const play = (ids: number[], ...actions: SpeakAction[]) => actions.reduce(speakRun, startRun(ids))

describe('speakable cards', () => {
  it('keeps English and Chinese cards with something to say, in order', () => {
    const cards = [
      { id: 1, text: 'hello', language: 'en' },
      { id: 2, text: 'bonjour', language: 'fr' },
      { id: 3, text: '你好', language: 'zh' },
      // Chinese in pinyin is checked syllable by syllable, as the analysis does.
      { id: 4, text: 'ni hao', language: 'zh' },
    ]
    const { cards: kept, skipped } = splitSpeakable(cards)
    expect(kept.map((c) => c.id)).toEqual([1, 3, 4])
    expect(skipped).toBe(1)
    expect(speakable({ text: '…', language: 'en' })).toBe(false)
    expect(speakable({ text: '…', language: 'zh' })).toBe(false)
  })
})

describe('speakRun', () => {
  it('steps through the cards in order and ends after the last', () => {
    let run = play([1, 2])
    expect(run).toMatchObject({ index: 0, done: false })
    run = speakRun(run, { type: 'next' })
    expect(run.index).toBe(1)
    run = speakRun(run, { type: 'next' })
    expect(run.done).toBe(true)
    expect(speakRun(run, { type: 'next' })).toBe(run)
  })

  it('goes back, and from the summary to the last card', () => {
    const run = play([1, 2], { type: 'next' }, { type: 'next' }, { type: 'previous' })
    expect(run).toMatchObject({ index: 1, done: false })
    expect(play([1, 2], { type: 'previous' }).index).toBe(0)
  })

  it('an empty run is already done, and has no average', () => {
    expect(startRun([]).done).toBe(true)
    expect(runSummary(startRun([])).average).toBeNull()
  })

  it('jumps to a card, also from the summary', () => {
    expect(play([1, 2, 3], { type: 'goto', index: 2 }).index).toBe(2)
    expect(play([1], { type: 'next' }, { type: 'goto', index: 0 }).done).toBe(false)
    expect(play([1, 2], { type: 'goto', index: 5 }).index).toBe(0)
  })

  it('can start at a chosen card', () => {
    expect(startRun([1, 2, 3], 3).index).toBe(2)
    expect(startRun([1, 2, 3], 9).index).toBe(0)
  })

  it('a retry replaces the last result and moving keeps results', () => {
    const run = play(
      [1, 2, 3],
      { type: 'result', id: 1, passed: false, score: 40 },
      { type: 'result', id: 1, passed: true, score: 90 },
      { type: 'next' },
      { type: 'result', id: 2, passed: false, score: 40 },
      { type: 'previous' },
      { type: 'result', id: 99, passed: false, score: 40 },
    )
    expect(run.results).toEqual({ 1: { passed: true, score: 90 }, 2: { passed: false, score: 40 } })
    expect(runSummary(run)).toEqual({ practised: 2, weak: [2], average: 65 })
  })

  it('practising the weak cards again starts a run with only those', () => {
    const done = play(
      [1, 2, 3],
      { type: 'result', id: 1, passed: false, score: 40 },
      { type: 'result', id: 3, passed: false, score: 40 },
    )
    const again = speakRun(done, { type: 'restart', ids: runSummary(done).weak })
    expect(again).toEqual({ ids: [1, 3], index: 0, results: {}, done: false })
  })
})
