import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Sparkles } from 'lucide-react'
import type { DeckExample, DictionaryWord } from '@engclaw/ipc-contract'
import { ExampleError, ExampleList, type ExampleFailure } from '@/components/example-list'
import { Button } from '@/components/ui/button'

/** What was written this session, so coming back to a word shows its examples again. */
const written = new Map<string, DeckExample[]>()
let requests = 0

/** The first few senses, which the sentences should stick to. */
const meaningOf = (word: DictionaryWord): string =>
  word.senses
    .slice(0, 3)
    .map((s) => s.definition)
    .join('; ')
    .slice(0, 1000)

/**
 * AI example sentences for a dictionary word, written only when asked, with the provider set up for
 * Translate. They are not saved; the user can write new ones at any time.
 */
export function WordExamples({ word }: { word: DictionaryWord }) {
  const { t } = useTranslation()
  const titleId = useId()
  const language = word.language ?? 'en'
  const key = `${language}:${word.word}`
  const [examples, setExamples] = useState<DeckExample[]>(() => written.get(key) ?? [])
  const [writing, setWriting] = useState<string | null>(null)
  const [error, setError] = useState<ExampleFailure | null>(null)
  const shown = useRef(key)
  useEffect(() => {
    shown.current = key
    setExamples(written.get(key) ?? [])
    setError(null)
    setWriting(null)
  }, [key])
  // Leaving the word stops what is being written for it.
  useEffect(
    () => () => void (writing && window.engclaw.dictionary.cancelExamples(writing)),
    [writing],
  )

  const write = async (): Promise<void> => {
    const requestId = `dict-examples-${++requests}`
    const mine = key
    setError(null)
    setWriting(requestId)
    try {
      const result = await window.engclaw.dictionary.examples({
        requestId,
        word: word.word,
        language,
        meaning: meaningOf(word) || undefined,
      })
      if (shown.current !== mine) return
      if (result.ok) {
        written.set(mine, result.examples)
        setExamples(result.examples)
      } else if (result.code !== 'CANCELLED') setError(result.code)
    } catch {
      if (shown.current === mine) setError('FAILED')
    } finally {
      setWriting((w) => (w === requestId ? null : w))
    }
  }

  return (
    <section aria-labelledby={titleId} className="space-y-2" data-testid="dict-examples">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={titleId} className="text-sm font-semibold">
          {t('dict.deck.examples')}
        </h4>
        {writing ? (
          <span className="flex items-center gap-2">
            <span role="status" className="text-muted-foreground flex items-center gap-1 text-xs">
              <Loader2 aria-hidden className="size-3 animate-spin" />
              {t('dict.deck.ai.writing')}
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="dict-examples-cancel"
              onClick={() => void window.engclaw.dictionary.cancelExamples(writing)}
            >
              {t('dict.deck.sets.cancel')}
            </Button>
          </span>
        ) : (
          <Button
            type="button"
            size="xs"
            variant="outline"
            data-testid="dict-examples-write"
            onClick={() => void write()}
          >
            <Sparkles />
            {examples.length > 0 ? t('dict.deck.ai.rewrite') : t('dict.deck.ai.write')}
          </Button>
        )}
      </div>
      {error && <ExampleError error={error} />}
      <ExampleList
        examples={examples}
        language={language === 'zh' ? 'zh-CN' : 'en'}
        word={word.word}
        testId="dict-example-list"
      />
    </section>
  )
}
