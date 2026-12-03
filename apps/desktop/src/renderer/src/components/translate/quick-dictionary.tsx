import { useEffect, useState } from 'react'
import { SearchPane } from '@/components/dictionary/search-pane'
import {
  isChineseWord,
  loadRecent,
  pushRecent,
  saveRecent,
  type RecentWord,
} from '@/lib/dictionary'
import { useLearningLanguage } from '@/lib/learning-language'
import { useWordLookup } from '@/lib/word-lookup'

/**
 * Searching the dictionary of the language being learned from the quick window. The entry itself is
 * shown by the window's word lookup, with Back to return to the search.
 */
export function QuickDictionary() {
  const language = useLearningLanguage()
  const lookup = useWordLookup()
  const ofLanguage = (word: RecentWord) => isChineseWord(word) === (language === 'zh')
  const [recent, setRecent] = useState(() => loadRecent(localStorage).filter(ofLanguage))

  useEffect(() => {
    document.querySelector<HTMLElement>('[data-testid="dictionary-search"]')?.focus()
  }, [])

  const open = (word: RecentWord) => {
    const next = pushRecent(recent, word)
    setRecent(next)
    // Words of the other language keep their place in the shared list.
    saveRecent(localStorage, [
      ...next,
      ...loadRecent(localStorage).filter((other) => !ofLanguage(other)),
    ])
    lookup?.(word.word)
  }

  return <SearchPane selectedId={null} recent={recent} onOpen={open} />
}
