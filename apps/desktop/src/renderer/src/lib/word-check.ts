import type { PronunciationResult } from '@engclaw/ipc-contract'
import { opcodes } from '@engclaw/pronounce/src/levenshtein'
import { splitWords } from '@engclaw/pronounce/src/compare'
import { isWrongPhone, recognizeWords } from '@/lib/result'

/** Languages a single word or phrase can be recorded and checked in. */
export type CheckLanguage = 'en' | 'zh'

export const isCheckLanguage = (language: string): language is CheckLanguage =>
  language === 'en' || language === 'zh'

const hanzi = (text: string): string[] => Array.from(text.match(/\p{Script=Han}/gu) ?? [])

/** The parts of `text` that are checked one by one: English words, or Chinese characters. */
export const checkedParts = (text: string, language: CheckLanguage): string[] =>
  language === 'zh' ? hanzi(text) : splitWords(text)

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
  let recognized: number
  if (language === 'zh') {
    recognized = 0
    for (const [tag, i1, i2] of opcodes(expected, hanzi(result.transcribe)))
      if (tag === 'equal') recognized += i2 - i1
  } else {
    recognized = recognizeWords(expected, result.transcribe).filter((w) => w.matched).length
  }
  const unclearSound = result.differences.errors[0]?.phones.find(
    (phone) => phone.expected && phone.expected !== phone.heard && isWrongPhone(phone.confidence),
  )?.expected
  return {
    recognized,
    total: expected.length,
    ...(unclearSound ? { unclearSound } : {}),
    passed: expected.length > 0 && recognized === expected.length && !unclearSound,
  }
}
