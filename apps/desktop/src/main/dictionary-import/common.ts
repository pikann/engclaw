import type { ContentFormat, createSourceWriter, SourceLanguage } from '@engclaw/dictionary'
import type { DictionaryImportError, DictionaryImportFormat } from '@engclaw/ipc-contract'

/** Imported files are untrusted: every size read from them is checked against these. */
export const LIMITS = {
  /** Everything read from one import: the picked files, or what an archive expands to. */
  totalBytes: 4 * 1024 ** 3,
  indexBytes: 768 * 1024 ** 2,
  entries: 15_000_000,
  /** One article; longer ones are skipped. */
  articleBytes: 2 * 1024 ** 2,
  resourceBytes: 20 * 1024 ** 2,
  resourcesTotalBytes: 2 * 1024 ** 3,
  archiveMembers: 200_000,
  headwordBytes: 1024,
}
export type Limits = typeof LIMITS

export class ImportError extends Error {
  constructor(
    readonly code: DictionaryImportError,
    message: string,
  ) {
    super(message)
    this.name = 'ImportError'
  }
}

/** A file of the import: the name it is matched by, and where its bytes are. */
export interface StagedFile {
  /** A relative path with forward slashes. Used to match files, never as a place to write. */
  name: string
  path: string
}

export type SourceWriter = ReturnType<typeof createSourceWriter>
export type Progress = (done: number, total: number) => void

export interface ImportSource {
  format: DictionaryImportFormat
  name: string
  description: string
  url: string
  version: string
  entries: number
  contentFormat: ContentFormat
  /** The language tags the file declares, when it does; empty or unknown ones are ignored. */
  languages?: { learning: string; target: string }
  /** A few headwords and articles, for guessing the languages. */
  sample(): { words: string[]; text: string }
  write(writer: SourceWriter, language: SourceLanguage, progress: Progress): void
  close(): void
}

const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0

const TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/

/** The pair to suggest: what the file declares where that makes sense, else the guess. */
export function suggestLanguages(
  declared: ImportSource['languages'],
  words: string[],
  text: string,
): { learningLanguage: SourceLanguage; targetLanguage: string } {
  const input = declared?.learning.toLowerCase().split('-')[0]
  const output = declared?.target ?? ''
  return {
    learningLanguage: input === 'en' || input === 'zh' ? input : guessLearningLanguage(words),
    targetLanguage: TAG.test(output) ? output : guessTargetLanguage(text),
  }
}

/** The headword language, guessed from the script of a sample. The user confirms it. */
export function guessLearningLanguage(words: string[]): SourceLanguage {
  const text = words.join('')
  return count(text, /\p{Script=Han}/gu) > count(text, /\p{Script=Latin}/gu) ? 'zh' : 'en'
}

const TARGET_SCRIPTS: [string, RegExp][] = [
  ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ['ko', /\p{Script=Hangul}/gu],
  ['zh-CN', /\p{Script=Han}/gu],
  ['ru', /\p{Script=Cyrillic}/gu],
  ['ar', /\p{Script=Arabic}/gu],
  ['he', /\p{Script=Hebrew}/gu],
  ['el', /\p{Script=Greek}/gu],
  ['th', /\p{Script=Thai}/gu],
  ['hi', /\p{Script=Devanagari}/gu],
  ['vi', /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/giu],
]

/** The language the articles are written in, guessed from their script. The user confirms it. */
export function guessTargetLanguage(text: string): string {
  const plain = text.replace(/<[^>]*>/g, ' ')
  const letters = count(plain, /\p{L}/gu)
  for (const [tag, pattern] of TARGET_SCRIPTS) {
    // Vietnamese marks are a share of Latin letters; other scripts make up most of the text.
    if (letters && count(plain, pattern) / letters > (tag === 'vi' ? 0.04 : 0.15)) return tag
  }
  return 'en'
}
