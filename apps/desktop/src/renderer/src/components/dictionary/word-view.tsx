import { useLayoutEffect, useState } from 'react'
import { Mic } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DictionaryLookupResult, DictionaryWord } from '@engclaw/ipc-contract'
import { DeckToggle } from '@/components/flashcards/deck-controls'
import { EntryContent, useDictionaryLookup } from '@/components/dictionary/entry-content'
import { AskAgent, WordPage, type WordPageProps } from '@/components/dictionary/word-page'
import { HearReference } from '@/components/hear-reference'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { formatIpa } from '@/lib/dictionary'
import { dictionaryChoices } from '@/lib/dictionary-choices'
import { useCanAddCards, useForeignWords, useLearningLanguage } from '@/lib/learning-language'

type Props = WordPageProps & {
  /** The word as it was asked for; null while nothing is chosen. */
  text: string | null
  /** True when the built-in dictionary has no entry, so `state` holds nothing to show. */
  outsideBuiltin?: boolean
  /** A link inside an installed dictionary's article. */
  onFollow: (word: string) => void
}

/** Above an installed dictionary's article: what the app itself offers for the word. */
function Heading({
  title,
  entry,
  onPractice,
}: {
  title: string
  entry: DictionaryWord | null
  onPractice: (word: string) => void
}) {
  const { t } = useTranslation()
  const learning = useLearningLanguage()
  const foreign = useForeignWords()
  const canAddCards = useCanAddCards()
  return (
    <header className="space-y-2">
      <h2 lang={learning === 'zh' ? 'zh-CN' : 'en'} className="text-2xl font-semibold break-words">
        {title}
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        {entry?.pinyin && (
          <span lang="zh-Latn-pinyin" data-testid="word-pinyin">
            {entry.pinyin}
          </span>
        )}
        {entry?.pronunciations.map((ipa) => (
          <span key={ipa} lang="en-fonipa" aria-label={t('dict.ipa')} data-testid="word-ipa">
            {formatIpa(ipa)}
          </span>
        ))}
        <HearReference text={title} variant="outline" />
        {!foreign && (
          <Button
            variant="outline"
            size="sm"
            data-testid="send-practice"
            onClick={() => onPractice(title)}
          >
            <Mic />
            {t('dict.sendPractice')}
          </Button>
        )}
        {canAddCards && entry && entry.language !== 'zh' && <DeckToggle word={entry.word} />}
      </div>
    </header>
  )
}

/**
 * Whether the group's items are too wide to share one line. Judged from the items and the room
 * around them, neither of which depends on the answer, so it cannot flip back and forth.
 */
function useTooNarrow(): [boolean, (group: HTMLDivElement | null) => void] {
  const [group, setGroup] = useState<HTMLDivElement | null>(null)
  const [narrow, setNarrow] = useState(false)
  useLayoutEffect(() => {
    const room = group?.parentElement
    if (!group || !room) return
    const items = [...group.children] as HTMLElement[]
    const measure = () =>
      setNarrow(items.reduce((sum, item) => sum + item.offsetWidth, 0) > room.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    for (const element of [room, ...items]) observer.observe(element)
    return () => observer.disconnect()
  })
  return [narrow, setGroup]
}

function Switcher({
  choices,
  selected,
  onSelect,
}: {
  choices: ReturnType<typeof dictionaryChoices>
  selected: string
  onSelect: (id: string) => void
}) {
  const { t } = useTranslation()
  const [narrow, group] = useTooNarrow()
  if (choices.length < 2) return null
  return (
    <ToggleGroup
      ref={group}
      type="single"
      variant="outline"
      size="sm"
      // Joined while they share a line; once they wrap, joined segments would lose their borders.
      spacing={narrow ? 2 : 0}
      value={selected}
      onValueChange={(id) => id && onSelect(id)}
      aria-label={t('screens.onboarding.done.row.dictionary')}
      className="max-w-full flex-wrap justify-start"
      data-testid="dictionary-switcher"
    >
      {choices.map((c) => (
        <ToggleGroupItem key={c.id} value={c.id} title={c.name} className="max-w-[min(18rem,100%)]">
          {/* The text is cut at its end: the button itself centres what is inside it. */}
          <span className="min-w-0 truncate" dir="auto">
            {c.name}
          </span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

function Chosen({
  found,
  ...props
}: Props & { text: string; found: DictionaryLookupResult | null }) {
  const { t } = useTranslation()
  const learning = useLearningLanguage()
  const [picked, setPicked] = useState<string | null>(null)
  const entry = props.state?.status === 'ready' ? props.state.value : null
  const builtin = props.outsideBuiltin ? null : entry
  const choices = dictionaryChoices(found, Boolean(builtin), learning)
  const selected = choices.find((c) => c.id === picked) ?? choices[0]

  const preferred = found?.defaultDictionary
  const missing = Boolean(preferred && !found?.results.some((r) => r.dictionaryId === preferred.id))
  // Only the built-in dictionary is involved: its word page, as it always was.
  if (!selected || (choices.length === 1 && selected.builtin && !missing))
    return <WordPage {...props} />
  const result = found?.results.find((r) => r.dictionaryId === selected.id)
  return (
    <div className="space-y-4" data-testid="word-view">
      <Switcher choices={choices} selected={selected.id} onSelect={setPicked} />
      {missing && preferred && selected.id === choices[0]!.id && (
        <p
          role="status"
          className="bg-muted rounded-md p-3 text-sm"
          data-testid="dictionary-fallback"
        >
          {t('dictionaries.fallback', { missing: preferred.name, from: selected.name })}
        </p>
      )}
      {selected.builtin ? (
        <WordPage {...props} />
      ) : (
        <article className="space-y-5" data-testid="word-page">
          <Heading
            title={builtin?.word ?? props.text}
            entry={builtin}
            onPractice={props.onPractice}
          />
          {result?.entries.map((e, i) => (
            <EntryContent
              key={`${selected.id}-${i}`}
              dictionary={selected.id}
              entry={e}
              headwordLanguage={learning}
              language={result.targetLanguage}
              onWord={props.onFollow}
            />
          ))}
          {props.ask && <AskAgent {...props.ask} />}
        </article>
      )}
    </div>
  )
}

/**
 * A word in the user's dictionaries: the default's answer first, the others one action away, and
 * the built-in word page for pronunciation, roots, synonyms and flashcards.
 */
export function WordView(props: Props) {
  const { t } = useTranslation()
  const learning = useLearningLanguage()
  const lookup = useDictionaryLookup(props.text, learning)
  if (props.text === null) return <WordPage {...props} />
  if (!lookup)
    return (
      <div aria-busy="true" className="space-y-3">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-20 w-full" />
        <span role="status" className="sr-only">
          {t('dict.loading')}
        </span>
      </div>
    )
  // The choice of dictionary starts afresh with each word.
  return <Chosen key={lookup.key} {...props} text={props.text} found={lookup.value} />
}
