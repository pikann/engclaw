import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { wordSpans } from '@engclaw/pronounce'
import type { SimilarWordSuggestion } from '@engclaw/ipc-contract'
import { HearReference } from '@/components/hear-reference'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Editing } from '@/lib/use-converse'

/** Words that sound like `word`; undefined until they are known. */
function useSimilarWords(word: string | undefined): SimilarWordSuggestion[] | undefined {
  const [found, setFound] = useState<{ word: string; list: SimilarWordSuggestion[] }>()
  useEffect(() => {
    if (!word) return
    let stale = false
    void window.engclaw.agent
      .similarWords({ word: word.slice(0, 40) })
      .catch(() => [])
      .then((list) => {
        if (!stale) setFound({ word, list })
      })
    return () => {
      stale = true
    }
  }, [word])
  return found && found.word === word ? found.list : undefined
}

function Suggestions({
  word,
  suggestions,
  onChoose,
}: {
  word: string
  suggestions: SimilarWordSuggestion[]
  onChoose: (word: string) => void
}) {
  const { t } = useTranslation()
  if (suggestions.length === 0)
    return (
      <p role="status" className="text-muted-foreground text-sm" data-testid="converse-no-similar">
        {t('converse.coaching.noSimilar')}
      </p>
    )
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-xs">{t('converse.coaching.similar', { word })}</p>
      <ul
        className="divide-border max-h-32 divide-y overflow-auto rounded-md border"
        data-testid="converse-similar"
      >
        {suggestions.map((s) => (
          <li key={s.word} className="flex items-center gap-1 pe-1">
            <Button
              variant="ghost"
              className="h-auto min-w-0 flex-1 justify-start gap-2 py-1.5"
              data-testid="converse-suggestion"
              onClick={() => onChoose(s.word)}
            >
              <bdi className="font-semibold" lang="en" dir="ltr">
                {s.word}
              </bdi>
              <span lang="en-fonipa" dir="ltr" className="text-muted-foreground font-mono">
                /{s.ipa}/
              </span>
              {s.meaning && (
                <span className="text-muted-foreground truncate font-normal" lang="en">
                  {s.meaning}
                </span>
              )}
            </Button>
            <HearReference
              text={s.word}
              variant="ghost"
              label={t('converse.coaching.hearWord', { word: s.word })}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Correcting what was transcribed, in place of the learner's bubble. In English the same recording
 * is checked against the new text; other languages only have their text changed.
 */
export function ConverseEditor({
  text,
  editing,
  english,
  onCheck,
  onSendPlain,
  onKeepEditing,
  onCancel,
}: {
  text: string
  editing: Editing
  english: boolean
  onCheck: (text: string) => void
  onSendPlain: (text: string) => void
  onKeepEditing: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(text)
  const [picked, setPicked] = useState<number | null>(editing.position ?? null)
  const field = useRef<HTMLTextAreaElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const title = useId()
  const fieldId = useId()
  const { status } = editing
  const busy = status === 'checking'
  const words = english ? wordSpans(draft) : []
  const next = draft.trim()
  const chosen = picked === null || busy ? undefined : words[picked]?.word
  const suggestions = useSimilarWords(chosen)

  // The editor can be taller than the conversation: what to do next stays in view.
  useEffect(() => {
    actions.current?.scrollIntoView({ block: 'nearest' })
  }, [suggestions, status])

  const choose = (word: string): void => {
    const span = picked === null ? undefined : words[picked]
    if (!span) return
    const capital = span.word[0] !== span.word[0]!.toLowerCase()
    const put = capital ? word[0]!.toUpperCase() + word.slice(1) : word
    change(draft.slice(0, span.start) + put + draft.slice(span.end))
    field.current?.focus()
  }

  const pick = (position: number): void => {
    const span = words[position]
    setPicked(position)
    if (!span) return
    field.current?.focus()
    field.current?.setSelectionRange(span.start, span.end)
  }

  useEffect(() => {
    if (editing.position !== undefined) pick(editing.position)
    else field.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the editor opens
  }, [])

  const change = (value: string): void => {
    setDraft(value)
    setPicked(null)
    if (status !== 'writing') onKeepEditing()
  }

  const check = (): void => {
    if (!busy && next) onCheck(next)
  }

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      onCancel()
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      check()
    }
  }

  return (
    <section
      aria-labelledby={title}
      className="border-primary bg-card ms-auto w-full max-w-[60ch] space-y-3 rounded-lg border p-3"
      data-testid="converse-editor"
      onKeyDown={onKeyDown}
    >
      <div>
        <h3 id={title} className="text-sm font-semibold">
          {t('converse.coaching.editTitle')}
        </h3>
        <p className="text-muted-foreground text-xs">
          {t(english ? 'converse.coaching.editHint' : 'converse.coaching.editHintPlain')}
        </p>
      </div>
      {words.length > 0 && !busy && (
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">{t('converse.coaching.pick')}</p>
          <div className="flex flex-wrap gap-1.5" dir="ltr" lang="en">
            {words.map((span, position) => (
              <Button
                key={position}
                size="sm"
                variant={picked === position ? 'default' : 'outline'}
                aria-pressed={picked === position}
                className="h-7 px-2"
                data-testid="converse-edit-word"
                onClick={() => pick(position)}
              >
                {span.word}
              </Button>
            ))}
          </div>
        </div>
      )}
      {chosen && suggestions && (
        <Suggestions word={chosen} suggestions={suggestions} onChoose={choose} />
      )}
      <div className="space-y-1">
        <label htmlFor={fieldId} className="text-muted-foreground text-xs">
          {t('converse.coaching.textLabel')}
        </label>
        <Textarea
          ref={field}
          id={fieldId}
          dir="auto"
          rows={1}
          maxLength={4000}
          className="min-h-9 read-only:opacity-50"
          value={draft}
          readOnly={busy}
          data-testid="converse-edit-text"
          onChange={(e) => change(e.target.value)}
        />
      </div>
      {status === 'mismatch' && (
        <Alert
          className="bg-warning-soft text-warning-soft-foreground border-warning"
          data-testid="converse-edit-mismatch"
        >
          {t('converse.coaching.mismatch')}
        </Alert>
      )}
      {status === 'failed' && (
        <Alert
          className="bg-destructive-soft text-destructive-soft-foreground border-destructive"
          data-testid="converse-edit-failed"
        >
          {t('converse.coaching.failed')}
        </Alert>
      )}
      <div ref={actions} className="flex flex-wrap items-center justify-end gap-2">
        {busy && (
          <p
            role="status"
            className="text-muted-foreground me-auto flex items-center gap-2 text-sm"
          >
            <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
            {t(english ? 'converse.coaching.checking' : 'converse.coaching.sending')}
          </p>
        )}
        {status === 'mismatch' ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              data-testid="converse-edit-keep"
              onClick={() => {
                onKeepEditing()
                field.current?.focus()
              }}
            >
              {t('converse.coaching.keepEditing')}
            </Button>
            <Button size="sm" data-testid="converse-edit-plain" onClick={() => onSendPlain(next)}>
              {t('converse.coaching.sendPlain')}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="sm" data-testid="converse-edit-cancel" onClick={onCancel}>
              {t('converse.cancel')}
            </Button>
            <Button
              size="sm"
              disabled={busy || !next}
              data-testid="converse-edit-check"
              onClick={check}
            >
              {t(
                status === 'failed'
                  ? 'converse.coaching.retry'
                  : english
                    ? 'converse.coaching.check'
                    : 'converse.coaching.sendAgain',
              )}
            </Button>
          </>
        )}
      </div>
    </section>
  )
}
