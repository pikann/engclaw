import { createContext, useContext } from 'react'
import type { LearningLanguage } from '@engclaw/ipc-contract'

/**
 * Opens the global dictionary dialog for a word (and the sentence it appeared in, when known); null
 * outside the provider (words stay plain). `language` is the word's own when it may differ from the
 * learning language.
 */
export type WordLookup = (word: string, context?: string, language?: LearningLanguage) => void

export const WordLookupContext = createContext<WordLookup | null>(null)

export const useWordLookup = () => useContext(WordLookupContext)
