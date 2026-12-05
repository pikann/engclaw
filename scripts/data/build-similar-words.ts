/**
 * FrequencyWords + CMUdict -> apps/desktop/resources/data/similar-words.txt, the words Converse
 * offers when a message was misheard. Reads the sources the other data pipelines cache in .cache.
 *
 *   bun scripts/data/build-similar-words.ts
 */
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Database } from 'bun:sqlite'
import { parseCmudict } from './dictionary-sources'
import { isOffensive, parseFrequencyList } from './game-content'

const LIMIT = 20_000
const ROOT = resolve(import.meta.dirname, '../..')

const ranks = parseFrequencyList(await readFile(resolve(ROOT, '.cache/game/en_50k.txt'), 'utf8'))
const cmu = parseCmudict(await readFile(resolve(ROOT, '.cache/dictionary/cmudict.dict'), 'utf8'))

// Past the common words the subtitle list is full of names and fragments: those need a dictionary
// entry, written in lower case.
const COMMON = 5_000
const dictionary = new Database(resolve(ROOT, 'apps/desktop/resources/data/dictionary.sqlite'), {
  readonly: true,
})
const entries = new Set(
  (dictionary.query('SELECT word FROM entries').all() as { word: string }[]).map((e) => e.word),
)

const lines = [...ranks.keys()]
  .filter((word) => ranks.get(word)! <= COMMON || entries.has(word))
  .filter((word) => cmu.has(word) && (word.length > 1 || word === 'a' || word === 'i'))
  .filter((word) => !isOffensive(word))
  .slice(0, LIMIT)
  .map((word) => `${word}\t${cmu.get(word)!.join(',')}`)

await writeFile(
  resolve(ROOT, 'apps/desktop/resources/data/similar-words.txt'),
  [
    '# FrequencyWords en_50k (CC BY-SA 4.0) order, CMUdict (BSD-2-Clause) pronunciations.',
    ...lines,
    '',
  ].join('\n'),
)
console.log(`${lines.length} words`)
