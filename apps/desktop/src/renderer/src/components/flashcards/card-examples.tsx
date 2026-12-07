import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus, Sparkles } from 'lucide-react'
import { DECK_EXAMPLES_MAX, type DeckCard, type DeckExample } from '@engclaw/ipc-contract'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { ExampleError, ExampleList, type ExampleFailure } from '@/components/example-list'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Failure = ExampleFailure

let requests = 0

/**
 * A card's example sentences (ENGC-273): each can be heard and deleted, AI can write new ones in
 * place of its earlier ones, and, in the editor, the user can add their own. Nothing here runs by
 * itself, so reviewing offline never waits on AI.
 */
export function CardExamples({
  card,
  onChange,
  editable = false,
}: {
  card: DeckCard
  onChange: (card: DeckCard) => void
  /** In the card editor: also offers adding an example by hand. */
  editable?: boolean
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const inputId = useId()
  const [writing, setWriting] = useState<string | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [draft, setDraft] = useState('')
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  // A new card on screen drops the state of the last one, and a result written for it.
  const shown = useRef(card.id)
  useEffect(() => {
    shown.current = card.id
    setError(null)
    setDraft('')
    setWriting(null)
  }, [card.id])
  // Leaving the card stops what is being written for it.
  useEffect(() => () => void (writing && api.cancelExamples(writing)), [writing, api])

  const hasAi = card.examples.some((e) => e.source === 'ai')
  const full = card.examples.length >= DECK_EXAMPLES_MAX

  const write = async (): Promise<void> => {
    const requestId = `examples-${card.id}-${++requests}`
    setError(null)
    setWriting(requestId)
    try {
      const result = await api.generateExamples({ requestId, cardId: card.id })
      if (!live.current || shown.current !== card.id) return
      if (result.ok) onChange(result.card)
      else if (result.code !== 'CANCELLED') setError(result.code)
    } catch {
      if (live.current && shown.current === card.id) setError('FAILED')
    } finally {
      if (live.current) setWriting((w) => (w === requestId ? null : w))
    }
  }

  const save = async (examples: DeckExample[]): Promise<void> => {
    setError(null)
    try {
      onChange(await api.updateCard({ id: card.id, examples }))
    } catch {
      setError('SAVE')
    }
  }

  const add = (): void => {
    const text = draft.trim()
    if (!text || full) return
    setDraft('')
    void save([...card.examples, { text, translation: null, source: 'user' }])
  }

  return (
    <section className="space-y-2" aria-labelledby={`${inputId}-title`} data-testid="card-examples">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${inputId}-title`} className="text-muted-foreground text-xs font-medium">
          {t('dict.deck.examples')}
        </h3>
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
              data-testid="examples-cancel"
              onClick={() => void api.cancelExamples(writing)}
            >
              {t('dict.deck.sets.cancel')}
            </Button>
          </span>
        ) : (
          <Button
            type="button"
            size="xs"
            variant="outline"
            data-testid="examples-write"
            onClick={() => void write()}
          >
            <Sparkles />
            {hasAi ? t('dict.deck.ai.rewrite') : t('dict.deck.ai.write')}
          </Button>
        )}
      </div>
      {error && <ExampleError error={error} />}
      <ExampleList
        examples={card.examples}
        language={card.language}
        word={card.text}
        testId="flashcard-examples"
        onDelete={(i) => void save(card.examples.filter((_, j) => j !== i))}
      />
      {editable && !full && (
        <div className="flex gap-2">
          <label htmlFor={inputId} className="sr-only">
            {t('dict.deck.ai.ownLabel')}
          </label>
          <Input
            id={inputId}
            lang={card.language}
            value={draft}
            maxLength={500}
            placeholder={t('dict.deck.ai.ownLabel')}
            data-testid="example-own"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!draft.trim()}
            data-testid="example-add"
            onClick={add}
          >
            <Plus />
            {t('dict.deck.ai.add')}
          </Button>
        </div>
      )}
    </section>
  )
}
