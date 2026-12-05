/**
 * Words that sound like one the speech model wrote, under the confusions learners make, for
 * correcting a misheard message without having to spell the word.
 */

export interface SoundedWord {
  word: string
  /** IPA of each accepted pronunciation. */
  ipa: readonly string[]
}

export interface SimilarWord {
  word: string
  ipa: string
}

/** Sounds within a group are easily taken for one another. */
const CONFUSED = [
  ['θ', 't', 's', 'f'],
  ['ð', 'd'],
  ['ʃ', 's'],
  ['ɪ', 'i'],
  ['l', 'ɹ'],
]
/** Consonants a learner may drop at the end of a word. */
const FINAL = [
  'p',
  'b',
  't',
  'd',
  'k',
  'ɡ',
  'm',
  'n',
  'f',
  'v',
  'θ',
  's',
  'z',
  'ʃ',
  'tʃ',
  'dʒ',
  'l',
]

const phonesOf = (ipa: string): string[] =>
  ipa.replace(/[ˈˌ]/g, '').match(/tʃ|dʒ|aɪ|aʊ|eɪ|oʊ|ɔɪ|./gu) ?? []

/** The pronunciations that count as sounding like `phones`: itself and one confusion away. */
function near(phones: string[]): Set<string> {
  const keys = new Set([phones.join(' ')])
  phones.forEach((p, i) => {
    for (const group of CONFUSED)
      if (group.includes(p))
        for (const other of group)
          keys.add([...phones.slice(0, i), other, ...phones.slice(i + 1)].join(' '))
  })
  for (const end of FINAL) keys.add([...phones, end].join(' '))
  return keys
}

/** Up to `limit` words that sound like `word`, in the order of `words` (most frequent first). */
export function similarWords(
  word: string,
  words: readonly SoundedWord[],
  limit = 5,
): SimilarWord[] {
  const wanted = word.trim().toLowerCase()
  const own = words.find((w) => w.word === wanted)
  if (!own) return []
  const keys = new Set(own.ipa.flatMap((ipa) => [...near(phonesOf(ipa))]))
  const found: SimilarWord[] = []
  for (const other of words) {
    if (other.word === wanted) continue
    const ipa = other.ipa.find((i) => keys.has(phonesOf(i).join(' ')))
    if (ipa === undefined) continue
    found.push({ word: other.word, ipa })
    if (found.length === limit) break
  }
  return found
}

/** Reads the shipped list: one `word<TAB>ipa[,ipa]` per line, most frequent first. */
export const parseSoundedWords = (text: string): SoundedWord[] =>
  text
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const [word = '', ipa = ''] = line.split('\t')
      return { word, ipa: ipa.split(',') }
    })
