import type { PronunciationResult } from '@engclaw/ipc-contract'
import { splitWords } from '@engclaw/pronounce/src/compare'
import { isWrongPhone, recognizeWords } from '@/lib/result'
import { hasHanzi, mandarinGuide } from '@/lib/mandarin-pronunciation'

/** Languages a single word or phrase can be recorded and checked in. */
export type CheckLanguage = 'en' | 'zh'

export const isCheckLanguage = (language: string): language is CheckLanguage =>
  language === 'en' || language === 'zh'

const HAN = /\p{Script=Han}/u
const hanzi = (text: string): string[] => Array.from(text.match(/\p{Script=Han}/gu) ?? [])

/**
 * The parts of `text` that are checked one by one: English words, or Chinese characters, or, for
 * Chinese written only in pinyin, its syllables, as the Mandarin analysis compares them.
 */
export const checkedParts = (text: string, language: CheckLanguage): string[] => {
  if (language === 'en') return splitWords(text)
  return hasHanzi(text) ? hanzi(text) : mandarinGuide(text).map((s) => s.marked)
}

export interface WordCheck {
  /** Words (English) or characters (Chinese) heard as expected. */
  recognized: number
  total: number
  /** A sound that was likely said wrong, as IPA. */
  unclearSound?: string
  /** Every part heard and no sound flagged. */
  passed: boolean
}

/** How one recorded attempt at a word or phrase went, as the word practice shows it. */
export function checkWord(
  text: string,
  language: CheckLanguage,
  result: Pick<PronunciationResult, 'transcribe' | 'differences'>,
): WordCheck {
  const expected = checkedParts(text, language)
  const { errors } = result.differences
  let recognized: number
  if (language === 'zh') {
    // The analysis already lined the text up with what was heard, Traditional and Simplified
    // written alike, so its missed or wrong characters (or syllables) are what failed.
    const byCharacter = hasHanzi(text)
    const missed = errors.filter((e) => e.word && (!byCharacter || HAN.test(e.word))).length
    recognized = Math.max(0, expected.length - missed)
  } else {
    recognized = recognizeWords(expected, result.transcribe).filter((w) => w.matched).length
  }
  // Any flagged word can hold the wrong sound, not only the first.
  const unclearSound = errors
    .flatMap((e) => e.phones)
    .find(
      (phone) => phone.expected && phone.expected !== phone.heard && isWrongPhone(phone.confidence),
    )?.expected
  return {
    recognized,
    total: expected.length,
    ...(unclearSound ? { unclearSound } : {}),
    passed: expected.length > 0 && recognized === expected.length && !unclearSound,
  }
}
