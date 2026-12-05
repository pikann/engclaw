/**
 * FrequencyWords + CMUdict -> apps/desktop/resources/data/similar-words.txt, the words Converse
 * offers when a message was misheard. Sources are downloaded to .cache once, shared with the other
 * data pipelines.
 *
 *   bun scripts/data/build-similar-words.ts
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { Database } from 'bun:sqlite'
import { parseCmudict } from './dictionary-sources'
import { isOffensive, parseFrequencyList } from './similar-words-sources'

const LIMIT = 20_000
const ROOT = resolve(import.meta.dirname, '../..')

async function cached(path: string, url: string): Promise<string> {
  const file = resolve(ROOT, path)
  if (existsSync(file)) return readFile(file, 'utf8')
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`)
  const body = await res.text()
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, body)
  return body
}

const ranks = parseFrequencyList(
  await cached(
    '.cache/game/en_50k.txt',
    'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt',
  ),
)
const cmu = parseCmudict(
  await cached(
    '.cache/dictionary/cmudict.dict',
    'https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict',
  ),
)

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
