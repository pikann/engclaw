import { mandarinFinal } from './mandarin-final'
import { mandarinInitial } from './mandarin-initial'
import { spokenFinal, type MandarinSyllable } from './mandarin-pronunciation'

/** Finals whose sample syllable in `mandarinFinal` starts with sounds the final does not have. */
const BARE: Record<string, readonly string[]> = {
  eng: ['ə', 'ŋ'],
  ong: ['ʊ', 'ŋ'],
  iong: ['j', 'ʊ', 'ŋ'],
  ê: ['ɛ'],
  // Syllabic nasals of interjections.
  m: ['m'],
  n: ['n'],
  ng: ['ŋ'],
  hm: ['h', 'm'],
  hng: ['h', 'ŋ'],
}

/** The drawable mouth and tongue sounds of one pinyin syllable, initial then final. */
export function syllableSounds(item: MandarinSyllable): string[] {
  // y and w are spellings of the glide that the written final already begins with.
  const initial = mandarinInitial(item.initial)
  // The sample syllable ends in its vowel; r's sample is the single sound itself.
  const onset: readonly string[] = !initial
    ? []
    : item.initial === 'r'
      ? initial.phones
      : initial.phones.slice(0, -1)
  const final = spokenFinal(item)
  // After z, c, s and zh, ch, sh, r the "i" keeps the tongue where the consonant put it.
  if (final === 'i' && /^[zcs]h?$/u.test(item.initial))
    return [...onset, item.initial.endsWith('h') ? 'ɻ' : 'ɹ']
  if (final === 'i' && item.initial === 'r') return [...onset]
  // yo is the one y syllable whose written glide is not part of a final.
  if (item.plain === 'yo') return ['j', 'o']
  return [...onset, ...(BARE[final] ?? mandarinFinal(final)?.phones ?? [])]
}
