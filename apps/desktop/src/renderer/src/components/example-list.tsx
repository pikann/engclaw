import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Trash2 } from 'lucide-react'
import type { DeckExample, DeckExamplesErrorCode } from '@engclaw/ipc-contract'
import { HearReference } from '@/components/hear-reference'
import { Button } from '@/components/ui/button'
import { exampleParts } from '@/lib/deck'

/** Why examples could not be written or saved. */
export type ExampleFailure = Exclude<DeckExamplesErrorCode, 'CANCELLED'> | 'SAVE'

const ERRORS: Record<ExampleFailure, string> = {
  NO_PROVIDER: 'dict.deck.ai.noProvider',
  UNAUTHORIZED: 'translation.unauthorized',
  RATE_LIMIT: 'translation.rateLimit',
  QUOTA: 'translator.error.quotaBody',
  TIMEOUT: 'translation.timeout',
  CUT_OFF: 'translator.error.cutOffBody',
  FAILED: 'translator.error.failedBody',
  BAD_OUTPUT: 'dict.deck.ai.badOutput',
  NOT_FOUND: 'dict.deck.ai.notFound',
  SAVE: 'dict.deck.failed',
}
/** Errors the provider settings can fix. */
const SETTINGS: ExampleFailure[] = ['NO_PROVIDER', 'UNAUTHORIZED', 'QUOTA']

export function ExampleError({ error }: { error: ExampleFailure }) {
  const { t } = useTranslation()
  return (
    <p role="alert" className="text-destructive flex flex-wrap items-center gap-2 text-sm">
      {t(ERRORS[error])}
      {SETTINGS.includes(error) && (
        <Link className="text-primary underline" to="/settings?tab=agent">
          {t('translation.configure')}
        </Link>
      )}
    </p>
  )
}

/** A "translation" that only repeats the sentence, as when the app and the word share a language. */
const sameSentence = (translation: string | null | undefined, text: string): boolean => {
  const plain = (s: string) => s.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
  return !!translation && plain(translation) === plain(text)
}

/**
 * Example sentences, the words that use `word` marked, each with a play button and, when
 * `onDelete` is given, a delete button.
 */
export function ExampleList({
  examples,
  language,
  word,
  testId,
  onDelete,
}: {
  examples: DeckExample[]
  /** The language of the sentences. */
  language: string
  /** Marked in each sentence when the example names no words of its own. */
  word: string
  testId: string
  onDelete?: (index: number) => void
}) {
  const { t } = useTranslation()
  if (examples.length === 0) return null
  return (
    <ul className="divide-border divide-y text-sm" data-testid={testId}>
      {examples.map((ex, i) => {
        const translation = sameSentence(ex.translation, ex.text) ? null : ex.translation
        return (
          <li
            key={`${i}-${ex.text}`}
            className="flex items-start gap-3 py-2.5 first:pt-1 last:pb-1"
            data-testid="example"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <p lang={language} className="text-foreground leading-relaxed wrap-break-word">
                {exampleParts(ex.text, ex.highlight, word).map((part, j) =>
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
              {translation && <p className="text-muted-foreground">{translation}</p>}
              {ex.note && (
                <p className="text-muted-foreground border-border border-l-2 pl-2 text-xs">
                  {ex.note}
                </p>
              )}
            </div>
            <div className="-my-1 flex shrink-0 items-center gap-0.5">
              <HearReference text={ex.text} variant="ghost" iconOnly testId="example-hear" />
              {onDelete && (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive rounded-full"
                  aria-label={t('dict.deck.ai.delete', { text: ex.text })}
                  title={t('dict.deck.ai.delete', { text: ex.text })}
                  data-testid="example-delete"
                  onClick={() => onDelete(i)}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
