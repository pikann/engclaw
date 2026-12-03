import type Database from 'better-sqlite3'
import { getWord, searchWords } from '@engclaw/dictionary'
import type { LearningLanguage } from '@engclaw/ipc-contract'
import type { ChineseDictionary } from '../chinese-dictionary'
import type { DictionarySource } from './info-tools'

/**
 * What the agent's `lookup_dictionary` reads: the built-in dictionaries only. It is deliberately
 * not given the dictionary library, so the text of a user's imported dictionaries is never sent to
 * an AI provider.
 */
export function agentDictionarySource(
  open: () => Database.Database,
  chinese: ChineseDictionary,
  language: () => LearningLanguage,
): DictionarySource {
  return {
    lookup(word) {
      if (language() === 'zh') {
        const hit = chinese.search(word, 1)[0]
        const entry = hit && chinese.word(hit.id)
        return entry
          ? { word: entry.word, ipa: [entry.pinyin ?? ''], senses: entry.senses, morphemes: [] }
          : null
      }
      const db = open()
      const hit = searchWords(db, word, 1)[0]
      if (!hit || hit.match !== 'prefix' || hit.word.toLowerCase() !== word.trim().toLowerCase())
        return null
      const entry = getWord(db, hit.id)
      return (
        entry && {
          word: entry.word,
          ipa: entry.pronunciations,
          senses: entry.senses,
          morphemes: entry.morphemes.map((m) => ({
            kind: m.kind,
            form: m.form,
            meaning: m.root.meaning,
          })),
        }
      )
    },
  }
}
