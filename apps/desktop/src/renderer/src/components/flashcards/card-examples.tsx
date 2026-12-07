import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus, Sparkles, Trash2 } from 'lucide-react'
import {
  DECK_EXAMPLES_MAX,
  type DeckCard,
  type DeckExample,
  type DeckExamplesErrorCode,
} from '@engclaw/ipc-contract'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { HearReference } from '@/components/hear-reference'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { exampleParts } from '@/lib/deck'

type Failure = Exclude<DeckExamplesErrorCode, 'CANCELLED'> | 'SAVE'

const ERRORS: Record<Failure, string> = {
  NO_PROVIDER: 'dict.deck.ai.noProvider',
  UNAUTHORIZED: 'translation.unauthorized',
  RATE_LIMIT: 'translation.rateLimit',
  QUOTA: 'translator.error.quotaBody',
  TIMEOUT: 'translation.timeout',
  FAILED: 'translator.error.failedBody',
  BAD_OUTPUT: 'dict.deck.ai.badOutput',
  NOT_FOUND: 'dict.deck.ai.notFound',
  SAVE: 'dict.deck.failed',
}
/** Errors the provider settings can fix. */
const SETTINGS: Failure[] = ['NO_PROVIDER', 'UNAUTHORIZED', 'QUOTA']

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
      {error && (
        <p role="alert" className="text-destructive flex flex-wrap items-center gap-2 text-sm">
          {t(ERRORS[error])}
          {SETTINGS.includes(error) && (
            <Link className="text-primary underline" to="/settings?tab=agent">
              {t('translation.configure')}
            </Link>
          )}
        </p>
      )}
      {card.examples.length > 0 && (
        <ul className="space-y-2 text-sm" data-testid="flashcard-examples">
          {card.examples.map((ex, i) => (
            <li key={`${i}-${ex.text}`} className="flex items-start gap-2" data-testid="example">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p lang={card.language} className="wrap-break-word">
                  {exampleParts(ex.text, ex.highlight, card.text).map((part, j) =>
                    part.mark ? (
                      <mark
                        key={j}
                        className="bg-primary-soft text-foreground rounded-sm px-0.5 font-medium"
                      >
                        {part.text}
                      </mark>
                    ) : (
                      <span key={j}>{part.text}</span>
                    ),
                  )}
                </p>
                {ex.translation && <p className="text-muted-foreground">{ex.translation}</p>}
                {ex.note && <p className="text-muted-foreground text-xs italic">{ex.note}</p>}
              </div>
              <HearReference text={ex.text} variant="ghost" testId="example-hear" />
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={t('dict.deck.ai.delete', { text: ex.text })}
                data-testid="example-delete"
                onClick={() => void save(card.examples.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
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
