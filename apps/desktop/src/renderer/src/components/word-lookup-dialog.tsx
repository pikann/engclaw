import { LookupLanguage, useForeignWords, useLearningLanguage } from '@/lib/learning-language'
import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { LearningLanguage } from '@engclaw/ipc-contract'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { primaryRootId } from '@/components/dictionary/word-page'
import { WordView } from '@/components/dictionary/word-view'
import { Button } from '@/components/ui/button'
import { DictionaryDialog } from '@/components/ui/dictionary'
import { useAskAgent } from '@/lib/use-ask-agent'
import { useDictionaryWord } from '@/lib/use-dictionary'
import { WordLookupContext } from '@/lib/word-lookup'
import { resolveWord } from '@/lib/words'

type Resolved = { word: string; id: number | null } | null

interface Target {
  word: string
  context?: string
  language: LearningLanguage
  /** A new number for each lookup, so that asking for the same word again starts afresh. */
  seq: number
}

/**
 * App-wide dictionary dialog. Any `ClickableText` below it opens the entry for the clicked word
 * in place, so the session underneath (a playing video, a recording) is left untouched.
 */
export function WordLookupProvider({
  children,
  inline,
}: {
  children: ReactNode
  /** The quick window: the entry replaces the content, and the dictionary page is the main window's. */
  inline?: boolean
}) {
  const learning = useLearningLanguage()
  const [target, setTarget] = useState<Target | null>(null)
  const [shown, setShown] = useState<LearningLanguage>(learning)

  const lookup = useCallback(
    (word: string, context?: string, language?: LearningLanguage) => {
      setShown(language ?? learning)
      setTarget((last) => ({
        word,
        context,
        language: language ?? learning,
        seq: (last?.seq ?? 0) + 1,
      }))
    },
    [learning],
  )
  const close = useCallback(() => setTarget(null), [])

  return (
    <WordLookupContext.Provider value={lookup}>
      {/* Hidden rather than removed, so that the translator underneath keeps its place. */}
      {inline ? <div hidden={target !== null}>{children}</div> : children}
      {/* The last word's language stays while the dialog closes. */}
      <LookupLanguage language={shown} lookOnly={inline}>
        <LookupDialog target={target} inline={inline} onClose={close} onFollow={lookup} />
      </LookupLanguage>
    </WordLookupContext.Provider>
  )
}

function LookupDialog({
  target,
  inline,
  onClose,
  onFollow,
}: {
  target: Target | null
  inline?: boolean
  onClose: () => void
  onFollow: (word: string, context?: string, language?: LearningLanguage) => void
}) {
  const language = useLearningLanguage()
  const foreign = useForeignWords()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const word = target?.word ?? null
  const context = target?.context
  const seq = target?.seq ?? 0
  const [resolved, setResolved] = useState<(Resolved & { seq: number }) | null>(null)
  const [override, setOverride] = useState<{ id: number; word: string; seq: number } | null>(null)
  const own = override?.seq === seq ? override : null
  const hit = resolved?.seq === seq ? resolved : null

  useEffect(() => {
    if (word === null) return
    let live = true
    resolveWord(
      word,
      (query) => window.engclaw.dictionary.search({ query, limit: 8, language }),
      language,
    ).then(
      (found) => live && setResolved({ word, id: found?.id ?? null, seq }),
      () => live && setResolved({ word, id: null, seq }),
    )
    return () => {
      live = false
    }
  }, [word, language, seq])

  const id = own?.id ?? hit?.id ?? null
  const searching = word !== null && !own && !hit
  const entry = useDictionaryWord(id)
  const title = own?.word ?? (entry?.status === 'ready' && entry.value?.word) ?? word ?? ''

  const state = useMemo(
    () =>
      searching ? ({ status: 'loading' } as const) : (entry ?? ({ status: 'error' } as const)),
    [searching, entry],
  )
  const root = entry?.status === 'ready' && entry.value ? primaryRootId(entry.value) : null

  const ask = useAskAgent(
    entry?.status === 'ready' && entry.value ? entry.value.word : null,
    own ? undefined : context,
    onClose,
  )

  // The word as asked for, so that an installed dictionary's own inflections are found.
  const text = own?.word ?? (searching ? null : word)
  const outside = !own && !searching && word !== null && id === null
  const askOutside = useAskAgent(outside ? word : null, context, onClose)

  /** The dictionary page keeps to the word's language, even when another one is being learned. */
  const dictionary = (query: Record<string, string>) => {
    const q = new URLSearchParams(query)
    if (foreign) q.set('lang', language)
    onClose()
    if (inline) void window.engclaw.quick.openMain(`/dictionary?${q}`)
    else navigate(`/dictionary?${q}`)
  }

  const openInDictionary = () => {
    if (word === null) return
    dictionary({
      ...(id === null ? { q: word } : { word: String(id) }),
      ...(root !== null && { root: String(root) }),
    })
  }

  const footer = !searching && word !== null && (
    <Button
      variant="outline"
      size="sm"
      className="justify-self-start"
      data-testid="open-in-dictionary"
      onClick={openInDictionary}
    >
      {t('dict.openInDictionary')}
    </Button>
  )
  const view = (
    <WordView
      text={text}
      outsideBuiltin={outside}
      onFollow={(next) => onFollow(next, undefined, language)}
      state={state}
      activeRootId={root}
      onOpenWord={(next) => setOverride({ ...next, seq })}
      // The agent talks about the language being learned.
      ask={foreign ? undefined : outside ? askOutside : ask}
      onOpenRoot={(rootId) => dictionary({ word: String(id ?? ''), root: String(rootId) })}
      onPractice={(practiceText) => {
        onClose()
        navigate('/practice', { state: { practiceText } })
      }}
    />
  )

  if (inline)
    return word === null ? null : (
      <div className="space-y-3" data-testid="quick-dictionary">
        <Button variant="ghost" size="sm" className="-ms-2" autoFocus onClick={onClose}>
          <ArrowLeft className="rtl:-scale-x-100" />
          {t('translator.quick.back')}
        </Button>
        {view}
        {footer}
      </div>
    )
  return (
    <DictionaryDialog
      open={word !== null}
      onOpenChange={(open) => !open && onClose()}
      word={title || ''}
      footer={footer}
    >
      {view}
    </DictionaryDialog>
  )
}
