import { LookupLanguage, useForeignWords, useLearningLanguage } from '@/lib/learning-language'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { Flashcards } from '@/components/dictionary/flashcards'
import { RootFamily } from '@/components/dictionary/root-family'
import { RootsBrowser } from '@/components/dictionary/roots-browser'
import { SearchPane } from '@/components/dictionary/search-pane'
import { primaryRootId } from '@/components/dictionary/word-page'
import { WordView } from '@/components/dictionary/word-view'
import { Pane, useLayout } from '@/components/screens/shell'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  isChineseWord,
  loadRecent,
  pushRecent,
  saveRecent,
  type RecentWord,
} from '@/lib/dictionary'
import { useAskAgent } from '@/lib/use-ask-agent'
import { useDictionaryWord } from '@/lib/use-dictionary'
import { resolveWord } from '@/lib/words'
import { cn } from '@/lib/utils'

const toId = (raw: string | null): number | null => {
  const n = raw === null ? NaN : Number(raw)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** `?lang=` opens the page on the language of a word clicked in Translate. */
export function DictionaryPage() {
  const learning = useLearningLanguage()
  const [params] = useSearchParams()
  const asked = params.get('lang')
  const language = asked === 'en' || asked === 'zh' ? asked : learning
  return (
    <LookupLanguage language={language}>
      <Dictionary key={language} />
    </LookupLanguage>
  )
}

/** Dictionary (IA doc §5): search · word page · roots and family, plus the roots explorer. */
function Dictionary() {
  const language = useLearningLanguage()
  // Roots lists and flashcards belong to what is being learned.
  const foreign = useForeignWords()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const layout = useLayout()
  const [params, setParams] = useSearchParams()
  const [pageTab, setPageTab] = useState('word')
  const [recent, setRecent] = useState(() =>
    loadRecent(localStorage).filter((word) => isChineseWord(word) === (language === 'zh')),
  )

  const sectionParam = params.get('section')
  const section =
    language === 'zh' || foreign
      ? 'search'
      : sectionParam === 'roots' || sectionParam === 'flashcards'
        ? sectionParam
        : 'search'
  const drillRootId = toId(params.get('drill'))
  const wordId = toId(params.get('word'))
  const rootParam = toId(params.get('root'))
  const word = useDictionaryWord(section === 'search' ? wordId : null)
  const wordRootId = word?.status === 'ready' && word.value ? primaryRootId(word.value) : null
  const activeRootId = rootParam ?? wordRootId

  const go = useCallback(
    (next: Record<string, string | null>) =>
      setParams((prev) => {
        const q = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(next)) {
          if (v === null) q.delete(k)
          else q.set(k, v)
        }
        return q
      }),
    [setParams],
  )

  const openWord = useCallback(
    (w: RecentWord) => {
      setRecent((list) => {
        const next = pushRecent(list, w)
        saveRecent(localStorage, [
          ...next,
          ...loadRecent(localStorage).filter((word) => isChineseWord(word) !== (language === 'zh')),
        ])
        return next
      })
      setPageTab('word')
      // A word only an installed dictionary has is addressed by its spelling.
      go({
        section: null,
        word: w.id < 0 ? null : String(w.id),
        q: w.id < 0 ? w.word : null,
        root: null,
      })
    },
    [go, language],
  )
  const openRoot = (id: number) => {
    setPageTab('roots')
    go({ root: String(id) })
  }
  const drill = (id: number) => go({ section: 'flashcards', drill: String(id) })
  const practice = (text: string) => navigate('/practice', { state: { practiceText: text } })

  const spelled = wordId === null ? params.get('q') : null
  const text =
    section !== 'search'
      ? null
      : (spelled ?? (word?.status === 'ready' && word.value ? word.value.word : null))
  const agent = useAskAgent(text, undefined)
  const ask = foreign ? undefined : agent
  const follow = useCallback(
    (target: string) => {
      void resolveWord(
        target,
        (query) => window.engclaw.dictionary.search({ query, limit: 8, language }),
        language,
      ).then((hit) => openWord(hit ?? { id: -1, word: target }))
    },
    [language, openWord],
  )

  const wide = layout === 'wide'
  const family = (
    <RootFamily
      rootId={activeRootId}
      currentWordId={wordId ?? undefined}
      onOpenWord={openWord}
      onDrill={drill}
    />
  )
  const wordPage = (
    <WordView
      text={text}
      outsideBuiltin={spelled !== null}
      onFollow={follow}
      state={word}
      activeRootId={activeRootId}
      onOpenWord={openWord}
      onOpenRoot={openRoot}
      onPractice={practice}
      ask={ask}
    />
  )

  return (
    <div className="flex h-full flex-col" data-testid="dictionary-page">
      <Tabs
        value={section}
        onValueChange={(v) => go({ section: v === 'search' ? null : v, drill: null })}
        className="min-h-0 flex-1 gap-0"
      >
        <div className="border-b px-4 py-2">
          <TabsList aria-label={t('dict.sections')}>
            <TabsTrigger value="search" data-testid="dictionary-tab-search">
              {t('dict.section.search')}
            </TabsTrigger>
            {language !== 'zh' && !foreign && (
              <TabsTrigger value="roots" data-testid="dictionary-tab-roots">
                {t('dict.section.roots')}
              </TabsTrigger>
            )}
            {language !== 'zh' && !foreign && (
              <TabsTrigger value="flashcards" data-testid="dictionary-tab-flashcards">
                {t('dict.section.flashcards')}
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        <TabsContent value="search" className="min-h-0 flex-1">
          <div
            className={cn(
              'grid h-full divide-x',
              wide && language !== 'zh'
                ? 'grid-cols-[260px_1fr_320px]'
                : layout === 'compact'
                  ? 'grid-cols-[220px_1fr]'
                  : 'grid-cols-[260px_1fr]',
            )}
          >
            <Pane title={t('dict.section.search')}>
              <SearchPane
                selectedId={wordId}
                selectedWord={spelled}
                recent={recent}
                onOpen={openWord}
              />
            </Pane>
            {language === 'zh' ? (
              <Pane>{wordPage}</Pane>
            ) : wide ? (
              <>
                <Pane>{wordPage}</Pane>
                <Pane title={t('dict.familyTitle')}>{family}</Pane>
              </>
            ) : (
              <Pane>
                <Tabs value={pageTab} onValueChange={setPageTab}>
                  <TabsList>
                    <TabsTrigger value="word">{t('dict.tabWord')}</TabsTrigger>
                    <TabsTrigger value="roots">{t('dict.tabRoots')}</TabsTrigger>
                  </TabsList>
                  <TabsContent value="word" className="pt-4">
                    {wordPage}
                  </TabsContent>
                  <TabsContent value="roots" className="pt-4">
                    {family}
                  </TabsContent>
                </Tabs>
              </Pane>
            )}
          </div>
        </TabsContent>

        <TabsContent value="roots" className="min-h-0 flex-1">
          <RootsBrowser
            selectedId={rootParam}
            onSelect={openRoot}
            onOpenWord={openWord}
            layout={layout}
            onDrill={drill}
          />
        </TabsContent>

        <TabsContent value="flashcards" className="min-h-0 flex-1">
          <Flashcards drillRootId={drillRootId} onDrillExit={() => go({ drill: null })} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
