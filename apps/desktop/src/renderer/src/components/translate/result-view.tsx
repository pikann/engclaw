import { AlertTriangle, Check, CheckCircle2, Copy, Languages } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TextAnalysisErrorCode, TranslateOption, TranslateOutput } from '@engclaw/ipc-contract'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ClickableText } from '@/components/ui/clickable-text'
import { LiveRegion } from '@/components/ui/live-region'
import { diffText } from '@/lib/text-diff'
import { AddCardButton } from '@/components/flashcards/card-dialog'
import { useLearningLanguage } from '@/lib/learning-language'
import {
  dictionaryLanguage,
  textDirection,
  translationCard,
  type Ran,
  type Success,
} from '@/lib/translate-session'
import { cn } from '@/lib/utils'

/** Text of any language; English and Chinese words open the dictionary. */
export function Words({ text, language }: { text: string; language: string | null }) {
  const dictionary = dictionaryLanguage(language)
  if (dictionary) return <ClickableText text={text} language={dictionary} />
  return <bdi lang={language ?? undefined}>{text}</bdi>
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useTranslation()
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    const ok = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    )
    setState(ok ? 'copied' : 'failed')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 2000)
  }
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        data-testid="translate-copy"
        aria-label={t('translator.copyOf', { label })}
        title={t('translator.copyOf', { label })}
        onClick={() => void copy()}
      >
        {state === 'copied' ? <Check /> : state === 'failed' ? <AlertTriangle /> : <Copy />}
      </Button>
      <LiveRegion visuallyHidden>
        {state === 'idle'
          ? ''
          : t(state === 'copied' ? 'translator.copied' : 'translator.copyFailed')}
      </LiveRegion>
    </>
  )
}

/** "Add to flashcards" for a translation, when one side of it is in the learning language. */
function AddTranslationCard({
  ran,
  sourceLanguage,
  pair,
}: {
  ran: Ran
  sourceLanguage: string | null
  pair: { text: string; example?: string }
}) {
  const learning = useLearningLanguage()
  const card = translationCard(ran, sourceLanguage, learning, pair)
  if (!card) return null
  return (
    <AddCardButton
      variant="ghost"
      draft={{
        text: card.text,
        meaning: card.meaning,
        language: learning,
        examples: card.example ? [{ text: card.example, translation: null }] : [],
      }}
    />
  )
}

function Options({
  options,
  language,
  recommend,
  card,
}: {
  options: TranslateOption[]
  language: string
  recommend: boolean
  /** Translations (not rewrites) can be saved as flashcards. */
  card?: { ran: Ran; sourceLanguage: string | null }
}) {
  const { t } = useTranslation()
  return (
    <ol aria-label={t('translator.options')} className="space-y-3">
      {options.map((o, i) => {
        const label = o.label || t('translator.plain')
        return (
          <li
            key={i}
            data-testid="translate-option"
            className="bg-card space-y-2 rounded-xl border p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="whitespace-normal" dir="auto">
                {label}
              </Badge>
              {recommend && i === 0 && options.length > 1 && (
                <Badge variant="outline">{t('translator.recommended')}</Badge>
              )}
              <span className="ms-auto flex items-center gap-1">
                {card && <AddTranslationCard {...card} pair={o} />}
                <CopyButton text={o.text} label={label} />
              </span>
            </div>
            <p
              dir={textDirection(language, o.text)}
              className="text-base wrap-break-word whitespace-pre-wrap"
            >
              <Words text={o.text} language={language} />
            </p>
            {o.note && (
              <p dir="auto" className="text-muted-foreground text-sm wrap-break-word">
                {o.note}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="text-sm font-semibold">{children}</h3>
}

/** Removed text is struck through and added text underlined, each also named for screen readers. */
export function Change({
  kind,
  children,
}: {
  kind: 'removed' | 'added'
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const Tag = kind === 'removed' ? 'del' : 'ins'
  return (
    <Tag
      className={cn(
        'rounded-sm px-0.5',
        kind === 'removed'
          ? 'bg-destructive-soft text-foreground line-through'
          : 'bg-success-soft text-success-soft-foreground underline decoration-2 underline-offset-4',
      )}
    >
      <span className="sr-only">[{t(`translator.${kind}`)}: </span>
      {children}
      <span className="sr-only">]</span>
    </Tag>
  )
}

function Correction({
  result,
  original,
  language,
}: {
  result: Extract<TranslateOutput, { kind: 'correction' }>
  original: string
  language: string
}) {
  const { t } = useTranslation()
  const { corrected, alreadyCorrect, reasons, rewrites, fallback } = result
  return (
    <div className="space-y-4">
      {alreadyCorrect ? (
        <div
          data-testid="translate-already-correct"
          className="border-success bg-success-soft text-success-soft-foreground flex gap-3 rounded-xl border p-3 text-sm"
        >
          <CheckCircle2 aria-hidden className="size-5 shrink-0" />
          <p className="min-w-0 flex-1">
            <span className="block font-semibold">{t('translator.correct')}</span>
            {t('translator.correctBody')}
          </p>
          <CopyButton text={corrected} label={t('translator.corrected')} />
        </div>
      ) : (
        <section className="bg-card space-y-2 rounded-xl border p-3">
          <div className="flex items-center justify-between gap-2">
            <Heading>{t('translator.corrected')}</Heading>
            <CopyButton text={corrected} label={t('translator.corrected')} />
          </div>
          <p
            dir={textDirection(language, corrected)}
            data-testid="translate-corrected"
            className="text-base leading-8 wrap-break-word whitespace-pre-wrap"
          >
            {diffText(original, corrected, language).map((part, i) =>
              part.kind === 'removed' ? (
                <Change key={i} kind="removed">
                  {part.text}
                </Change>
              ) : part.kind === 'added' ? (
                <Change key={i} kind="added">
                  <Words text={part.text} language={language} />
                </Change>
              ) : (
                <Words key={i} text={part.text} language={language} />
              ),
            )}
          </p>
        </section>
      )}
      {fallback && (
        <p className="text-muted-foreground text-sm">{t('translator.correctionFallback')}</p>
      )}
      {reasons.length > 0 && (
        <section className="space-y-2">
          <Heading>{t('translator.changes')}</Heading>
          <ol className="bg-card list-inside list-decimal divide-y rounded-xl border">
            {reasons.map((r, i) => (
              <li key={i} className="p-3 text-sm wrap-break-word">
                <bdi className="font-medium">{[r.before, r.after].filter(Boolean).join(' → ')}</bdi>
                <span dir="auto" className="text-muted-foreground block">
                  {r.reason}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {rewrites.length > 0 && (
        <section className="space-y-2">
          <Heading>{t('translator.rewrites')}</Heading>
          <Options options={rewrites} language={language} recommend={false} />
        </section>
      )}
    </div>
  )
}

/** The result of a translation or correction: shared by the main screen and the quick window. */
export function ResultView({ reply, ran }: { reply: Success; ran: Ran }) {
  const { t } = useTranslation()
  const { result, sourceLanguage } = reply
  switch (result.kind) {
    case 'options':
      return (
        <div className="space-y-3">
          {result.fallback && (
            <p className="text-muted-foreground text-sm">{t('translator.fallback')}</p>
          )}
          <Options
            options={result.options}
            language={ran.target}
            recommend
            card={{ ran, sourceLanguage }}
          />
        </div>
      )
    case 'meanings':
      return (
        <section className="space-y-2">
          <Heading>{t('translator.meanings')}</Heading>
          <ol className="bg-card divide-y rounded-xl border">
            {result.meanings.map((m, i) => (
              <li key={i} data-testid="translate-meaning" className="flex items-start gap-3 p-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p
                    dir={textDirection(ran.target, m.text)}
                    className="flex flex-wrap items-baseline gap-2"
                  >
                    <span className="font-medium wrap-break-word">
                      <Words text={m.text} language={ran.target} />
                    </span>
                    <span className="text-muted-foreground text-xs italic">{m.partOfSpeech}</span>
                  </p>
                  {m.example && (
                    <p
                      dir={textDirection(sourceLanguage, m.example)}
                      className="text-muted-foreground text-sm wrap-break-word"
                    >
                      <Words text={m.example} language={sourceLanguage} />
                    </p>
                  )}
                </div>
                <AddTranslationCard ran={ran} sourceLanguage={sourceLanguage} pair={m} />
                <CopyButton text={m.text} label={m.text} />
              </li>
            ))}
          </ol>
        </section>
      )
    case 'correction':
      return (
        <Correction result={result} original={ran.text} language={sourceLanguage ?? ran.target} />
      )
    case 'spelling':
      return result.correct ? (
        <p className="border-success bg-success-soft text-success-soft-foreground flex gap-3 rounded-xl border p-3 text-sm">
          <CheckCircle2 aria-hidden className="size-5 shrink-0" />
          {t('translator.spelledRight')}
        </p>
      ) : (
        <section className="space-y-2">
          <Heading>{t('translator.suggestions')}</Heading>
          <ul className="bg-card divide-y rounded-xl border">
            {result.suggestions.map((word) => (
              <li key={word} className="flex items-center gap-2 p-2 ps-3">
                <span className="min-w-0 flex-1 wrap-break-word">
                  <Words text={word} language={sourceLanguage} />
                </span>
                <CopyButton text={word} label={word} />
              </li>
            ))}
          </ul>
        </section>
      )
  }
}

export function Message({
  icon: Icon = Languages,
  title,
  body,
  action,
}: {
  icon?: typeof Languages
  title: string
  body: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center">
      <Icon aria-hidden className="text-muted-foreground size-8" />
      <p className="font-semibold">{title}</p>
      <p className="text-muted-foreground max-w-sm text-sm">{body}</p>
      {action}
    </div>
  )
}

/** Every error but the two that are not shown as one; the analysis adds two of its own. */
export type ShownError = Exclude<TextAnalysisErrorCode, 'NO_PROVIDER' | 'CANCELLED'>

const ERROR_KEYS: Record<ShownError, string> = {
  UNAUTHORIZED: 'unauthorized',
  RATE_LIMIT: 'rate',
  QUOTA: 'quota',
  TIMEOUT: 'timeout',
  CUT_OFF: 'cutOff',
  FAILED: 'failed',
  TOO_LONG: 'tooLong',
  BAD_OUTPUT: 'badOutput',
}

export function ErrorState({
  code,
  detail,
  text,
  onRetry,
  onSettings,
}: {
  /** Words of its own, where those of the translator do not fit. */
  text?: { title: string; body: string } | undefined
  code: ShownError
  /** The provider's own words, shown as they came. */
  detail?: string | undefined
  onRetry: () => void
  onSettings: () => void
}) {
  const { t } = useTranslation()
  const key = ERROR_KEYS[code]
  return (
    <Alert
      variant={code === 'FAILED' || code === 'BAD_OUTPUT' ? 'error' : 'default'}
      data-testid={`translate-error-${key}`}
      className="border-destructive bg-destructive-soft space-y-2"
    >
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle aria-hidden className="size-4 shrink-0" />
        {text?.title ?? t(`translator.error.${key}Title`)}
      </p>
      <p>{text?.body ?? t(`translator.error.${key}Body`)}</p>
      {detail && (
        <p
          data-testid="translate-error-detail"
          className="text-muted-foreground font-mono text-xs break-words"
        >
          {detail}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {code !== 'TOO_LONG' && (
          <Button size="sm" onClick={onRetry}>
            {t('translator.retry')}
          </Button>
        )}
        {(code === 'UNAUTHORIZED' || code === 'QUOTA') && (
          <Button size="sm" variant="outline" onClick={onSettings}>
            {t('translator.setup')}
          </Button>
        )}
      </div>
    </Alert>
  )
}
