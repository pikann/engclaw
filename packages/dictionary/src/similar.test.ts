import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseSoundedWords, similarWords } from './similar'

const words = parseSoundedWords(
  readFileSync(
    resolve(__dirname, '../../../apps/desktop/resources/data/similar-words.txt'),
    'utf8',
  ),
)
const like = (word: string) => similarWords(word, words).map((w) => w.word)

describe('similarWords on the shipped list', () => {
  it('offers what a learner may have meant', () => {
    expect(like('tree')).toContain('three')
    expect(like('sip')).toContain('ship')
    expect(like('Light')).toContain('right')
    expect(like('day')).toContain('they')
    expect(like('mat')).toContain('math')
    expect(like('bee')).toContain('beat')
  })

  it('gives at most five, never the word itself, with their pronunciation', () => {
    const found = similarWords('sea', words)
    expect(found.length).toBeLessThanOrEqual(5)
    expect(found.map((w) => w.word)).not.toContain('sea')
    expect(found[0]!.ipa).toMatch(/\S/)
    expect(similarWords('zzyzxq', words)).toEqual([])
  })

  it('answers well within 200 ms', () => {
    const started = performance.now()
    similarWords('straight', words)
    expect(performance.now() - started).toBeLessThan(200)
  })
})
