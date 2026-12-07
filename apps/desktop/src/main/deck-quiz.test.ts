import Database from 'better-sqlite3'
import { SCHEMA_SQL } from '@engclaw/dictionary'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildQuiz, type QuizCard } from './deck-quiz'

let db: Database.Database

beforeAll(() => {
  db = new Database(':memory:')
  db.exec(SCHEMA_SQL)
  db.exec(`
    INSERT INTO entries (id, word, norm) VALUES
      (1, 'inspect', 'inspect'), (2, 'spectator', 'spectator'), (3, 'inbox', 'inbox'),
      (4, 'telescope', 'telescope'), (5, 'blank', 'blank');
    INSERT INTO senses VALUES
      (1, 0, 'v', 'look over carefully', NULL), (2, 0, 'n', 'someone who watches', NULL),
      (3, 0, 'n', 'a tray for mail', NULL), (4, 0, 'n', 'a tube for seeing far', NULL);
    INSERT INTO pronunciations VALUES (1, 0, 'ˌɪnˈspɛkt');
  `)
})

const cards = (words: string[]): QuizCard[] =>
  words.map((text, i) => ({
    id: i + 1,
    text,
    kind: 'word',
    language: 'en',
    meaning: null,
    ipa: null,
  }))
let nextId = 100
const phrase = (
  text: string,
  meaning: string | null,
  kind: 'phrase' | 'idiom' = 'phrase',
): QuizCard => ({
  id: nextId++,
  text,
  kind,
  language: 'en',
  meaning,
  ipa: null,
})

describe('buildQuiz', () => {
  it('asks for the definition of a word, with the right answer among distractors', () => {
    const [q] = buildQuiz(db, cards(['inspect']), 1)
    expect(q).toMatchObject({ cardId: 1, word: 'inspect', ipa: 'ˌɪnˈspɛkt' })
    expect(q!.options).toHaveLength(4)
    expect(new Set(q!.options).size).toBe(4)
    expect(q!.options[q!.answer]).toBe('look over carefully')
  })

  it('limits the count and skips words with no definition', () => {
    const qs = buildQuiz(db, cards(['inspect', 'blank', 'inbox', 'telescope', 'spectator']), 3)
    expect(qs).toHaveLength(3)
    expect(qs.map((q) => q.word)).not.toContain('blank')
  })

  it('returns nothing for an empty deck', () => {
    expect(buildQuiz(db, [], 10)).toEqual([])
  })

  it('asks phrases and idioms for their stored meaning, with distractors from the same set', () => {
    const set = [
      phrase('break the ice', 'start a conversation', 'idiom'),
      phrase('check in', 'register on arrival'),
      phrase('look up', 'search for information'),
      phrase('give up', 'stop trying'),
    ]
    const qs = buildQuiz(db, set, 10, () => 0.3)
    expect(qs).toHaveLength(4)
    const ice = qs.find((q) => q.word === 'break the ice')!
    expect(ice.options[ice.answer]).toBe('start a conversation')
    expect(new Set(ice.options)).toEqual(new Set(set.map((c) => c.meaning)))
  })

  it('falls back to other sets for distractors, and skips cards with no meaning or none possible', () => {
    const only = phrase('on the go', 'busy and active')
    const pool = [only, phrase('elsewhere', 'in another place'), phrase('blank', null)]
    const [q] = buildQuiz(db, [only], 5, Math.random, pool)
    expect(q!.options.sort()).toEqual(['busy and active', 'in another place'])
    expect(buildQuiz(db, [only], 5)).toEqual([])
    expect(buildQuiz(db, [phrase('x', null), phrase('y', 'why')], 5)).toEqual([])
  })

  it('uses a stored meaning for a word the dictionary does not define', () => {
    const own = { ...cards(['blank'])[0]!, meaning: 'empty' }
    const [q] = buildQuiz(db, [own, phrase('z', 'zed')], 5)
    expect(q).toMatchObject({ word: expect.any(String) })
    expect(
      buildQuiz(db, [own, phrase('z', 'zed')], 5)
        .map((x) => x.word)
        .sort(),
    ).toEqual(['blank', 'z'])
  })
})
