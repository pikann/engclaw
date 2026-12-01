import { describe, expect, it } from 'vitest'
import {
  canSkip,
  checkSound,
  judgeLine,
  LISTEN_ROUNDS,
  lineDone,
  listenRounds,
  newSoundRun,
  soundRunReducer,
  soundRunResult,
  soundStars,
  type SoundAnalysis,
  type SoundRun,
  type SoundRunEvent,
} from './sound-run'
import { soundById } from './sounds'

const sound = soundById('th')!

const analysis = (
  expected: string[][],
  reports?: { expected: string; heard: string; confidence: number; said?: boolean }[][],
  errors: SoundAnalysis['differences']['errors'] = [],
): SoundAnalysis => ({
  score: 80,
  differences: { expected_phones: expected, errors, ...(reports && { phone_reports: reports }) },
})

describe('checkSound', () => {
  it('counts every occurrence of a word said exactly', () => {
    expect(checkSound(analysis([['θ', 'ɪ', 'θ'], ['k']], [[], []]), 'θ')).toEqual({
      total: 2,
      hits: 2,
      heardInstead: null,
      missedWords: [],
    })
  })

  it('misses the sound when another one clearly came out, and says which', () => {
    const r = analysis(
      [['θ', 'ɪ']],
      [[{ expected: 'θ', heard: 's', confidence: 0.5, said: false }]],
    )
    expect(checkSound(r, 'θ')).toEqual({ total: 1, hits: 0, heardInstead: 's', missedWords: [0] })
  })

  it('reports a sound that was dropped', () => {
    const r = analysis([['θ']], [[{ expected: 'θ', heard: '', confidence: 1 }]])
    expect(checkSound(r, 'θ').heardInstead).toBe('')
  })

  it('gives the benefit of the doubt when the audio still supports the sound', () => {
    const r = analysis([['θ']], [[{ expected: 'θ', heard: 't', confidence: 0.2 }]])
    expect(checkSound(r, 'θ').hits).toBe(1)
  })

  it('accepts the sound with an extra one next to it', () => {
    const r = analysis([['ɡ']], [[{ expected: 'ɡ', heard: 'əɡ', confidence: 1, said: true }]])
    expect(checkSound(r, 'ɡ').hits).toBe(1)
  })

  it('does not blame the target for mistakes elsewhere in the word', () => {
    const r = analysis(
      [['θ', 'ɪ', 'ŋ']],
      [
        [
          { expected: 'θ', heard: 'θ', confidence: 0 },
          { expected: 'ɪ', heard: 'i', confidence: 0.5 },
          { expected: 'ŋ', heard: '', confidence: 1 },
        ],
      ],
    )
    expect(checkSound(r, 'θ')).toMatchObject({ total: 1, hits: 1 })
  })

  it('falls back to the flagged words of a result without per-word reports', () => {
    const r = analysis([['θ'], ['θ']], undefined, [
      { position: 1, phones: [{ expected: 'θ', heard: 'f', confidence: 0.9 }] },
    ])
    expect(checkSound(r, 'θ')).toMatchObject({ total: 2, hits: 1, missedWords: [1] })
  })

  it('skips an occurrence the scorer matched with a variant lacking the sound', () => {
    const r = analysis([['u']], [[{ expected: 'ə', heard: 'ɪ', confidence: 1 }]])
    expect(checkSound(r, 'u').total).toBe(0)
  })
})

describe('judgeLine', () => {
  const check = (hits: number, total: number) => ({
    hits,
    total,
    heardInstead: null,
    missedWords: [],
  })

  it('needs every occurrence in a word', () => {
    expect(judgeLine('word', 80, check(2, 2))).toBe('passed')
    expect(judgeLine('word', 80, check(1, 2))).toBe('sound')
  })

  it('needs three quarters of them in a sentence', () => {
    expect(judgeLine('sentence', 80, check(3, 4))).toBe('passed')
    expect(judgeLine('sentence', 80, check(2, 4))).toBe('sound')
  })

  it('also needs the whole line to be understandable', () => {
    expect(judgeLine('word', 49, check(1, 1))).toBe('unclear')
    expect(judgeLine('word', 50, check(1, 1))).toBe('passed')
  })

  it('never passes a line without the sound', () => {
    expect(judgeLine('sentence', 100, check(0, 0))).toBe('sound')
  })
})

describe('listenRounds', () => {
  it('uses every pair before repeating one and plays one of the two words', () => {
    let n = 0
    const rounds = listenRounds(sound, () => ((n = (n + 7) % 10), n / 10))
    expect(rounds).toHaveLength(LISTEN_ROUNDS)
    const keys = rounds.map((r) => [...r.words].sort().join('/'))
    expect(new Set(keys.slice(0, sound.pairs.length)).size).toBe(sound.pairs.length)
    for (const r of rounds) expect([0, 1]).toContain(r.answer)
  })
})

const apply = (run: SoundRun, ...events: SoundRunEvent[]): SoundRun =>
  events.reduce(soundRunReducer, run)

const passed: SoundRunEvent[] = [
  { type: 'attempt', verdict: 'passed', score: 80 },
  { type: 'advance' },
]
const missed: SoundRunEvent = { type: 'attempt', verdict: 'sound', score: 20 }

function speaking(): SoundRun {
  let run = apply(
    newSoundRun(sound, () => 0.1),
    { type: 'start' },
  )
  for (const round of run.rounds) run = apply(run, { type: 'answer', choice: round.answer })
  return apply(run, { type: 'to-say' })
}

describe('a chapter run', () => {
  it('moves on from listening only when every round is answered', () => {
    const run = apply(newSoundRun(sound), { type: 'start' }, { type: 'answer', choice: 0 })
    expect(apply(run, { type: 'to-say' }).stage).toBe('listen')
    expect(speaking().stage).toBe('say')
  })

  it('stays on a word until it passes, then waits for the learner to move on', () => {
    const run = apply(speaking(), missed)
    expect(run.queue[0]).toBe(sound.words[0])
    expect(lineDone(run)).toBe(false)
    const done = apply(run, { type: 'attempt', verdict: 'passed', score: 70 })
    expect(lineDone(done)).toBe(true)
    // A second recording of a passed line is not counted.
    expect(apply(done, missed).attempts).toBe(done.attempts)
    expect(apply(done, { type: 'advance' }).queue[0]).toBe(sound.words[1])
  })

  it('lets a stubborn word wait after two misses', () => {
    const once = apply(speaking(), missed)
    expect(canSkip(once)).toBe(false)
    expect(apply(once, { type: 'later' }).queue).toEqual(once.queue)
    const later = apply(once, missed, { type: 'later' })
    expect(later.queue).toEqual([...sound.words.slice(1), sound.words[0]])
    expect(later.misses).toBe(0)
  })

  it('offers no skip once the stubborn word has passed', () => {
    const done = apply(speaking(), missed, missed, {
      type: 'attempt',
      verdict: 'passed',
      score: 70,
    })
    expect(canSkip(done)).toBe(false)
    expect(apply(done, { type: 'later' })).toEqual(done)
  })

  it('does not let the last word be skipped', () => {
    let run = speaking()
    for (let i = 0; i < 4; i++) run = apply(run, ...passed)
    expect(canSkip(apply(run, missed, missed))).toBe(false)
  })

  it('ends with the sentence and reports the result', () => {
    let run = speaking()
    for (let i = 0; i < 5; i++) run = apply(run, ...passed)
    expect(run.stage).toBe('boss')
    expect(soundRunResult(run)).toBeNull()
    run = apply(run, missed, { type: 'attempt', verdict: 'passed', score: 92 })
    expect(lineDone(run)).toBe(true)
    run = apply(run, { type: 'advance' })
    expect(run.stage).toBe('done')
    expect(soundRunResult(run)).toEqual({ stars: 3, avgScore: 82, bestScore: 92, attempts: 7 })
  })
})

describe('soundStars', () => {
  it('needs both a good ear and few recordings', () => {
    expect(soundStars(4, 8, 6)).toBe(3)
    expect(soundStars(3, 6, 6)).toBe(2)
    expect(soundStars(5, 9, 6)).toBe(2)
    expect(soundStars(5, 13, 6)).toBe(1)
    expect(soundStars(2, 6, 6)).toBe(1)
  })
})
