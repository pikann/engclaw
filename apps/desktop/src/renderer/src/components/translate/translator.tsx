import { AlertTriangle, ArrowLeftRight, BookOpen, Undo2 } from 'lucide-react'
import { useId, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ANALYZE_MAX_CHARS,
  TRANSLATE_CONTEXT_MAX_CHARS,
  TRANSLATE_MAX_CHARS,
} from '@engclaw/ipc-contract'
import { LanguagePicker } from '@/components/language-picker'
import { AnalysisView } from '@/components/translate/analysis-view'
import { ErrorState, Message, ResultView } from '@/components/translate/result-view'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LiveRegion } from '@/components/ui/live-region'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  analyzable,
  dictionaryLanguage,
  languageLabel,
  runnable,
  selectedWord,
  translateLanguages,
} from '@/lib/translate-session'
import { sentenceAround } from '@/lib/ask-agent'
import { useLlmStatus } from '@/lib/use-llm-status'
import { translateSession } from '@/lib/use-translate-session'
import { useWordLookup } from '@/lib/word-lookup'
import { cn } from '@/lib/utils'
import { resolve } from '../../../../shared/shortcuts/resolve'

function LanguageButton({
  title,
  value,
  label,
  auto,
  testId,
  open,
  onOpenChange,
  onSelect,
}: {
  title: string
  value: string
  label: string
  /** The "detect language" entry, for the source side. */
  auto?: string
  testId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (value: string) => void
}) {
  const id = useId()
  return (
    <>
      <Button
        id={id}
        variant="outline"
        size="sm"
        data-testid={testId}
        aria-haspopup="dialog"
        title={title}
        aria-label={`${title}: ${label}`}
        onClick={() => onOpenChange(true)}
      >
        {label}
      </Button>
      <LanguagePicker
        open={open}
        onOpenChange={onOpenChange}
        locales={translateLanguages()}
        extras={auto ? [{ value: 'auto', label: auto }] : []}
        value={value}
        title={title}
        onSelect={onSelect}
      />
    </>
  )
}

/**
 * Languages, source text, context and result. The main screen shows two columns; the quick window
 * (`compact`) stacks them.
 */
export function Translator({
  compact,
  stacked,
  onSettings,
  actions,
}: {
  compact?: boolean
  /** One column although not compact: a side panel is open in a narrow window. */
  stacked?: boolean
  onSettings: () => void
  /** Shown at the end of the language row. */
  actions?: React.ReactNode
}) {
  const { t, i18n } = useTranslation()
  const session = translateSession()
  const state = useSyncExternalStore(session.subscribe, session.get)
  const llm = useLlmStatus()
  const noProvider = llm?.active === 'none' || state.error === 'NO_PROVIDER'
  const [picking, setPicking] = useState<'source' | 'target' | null>(null)
  const ids = useId()

  const { phase, result, ran, source, target, text } = state
  // What the result on screen says about the source holds only while the source is unchanged.
  const matches = phase === 'done' && ran?.text === text.trim() && ran.source === source
  const detected = source === 'auto' && matches ? (result?.sourceLanguage ?? null) : null
  const unsure = source === 'auto' && matches && result?.sourceLanguage === null
  const correcting =
    source === target || (matches && ran.target === target && !!result?.sameLanguage)
  const lookup = useWordLookup()
  const [selection, setSelection] = useState({ start: 0, end: 0 })
  // The language of the typed text: chosen, or as last detected.
  const dictionary = dictionaryLanguage(
    source !== 'auto' ? source : (result?.sourceLanguage ?? null),
  )
  const picked = dictionary && lookup ? selectedWord(text, selection.start, selection.end) : null
  const over = text.trim().length - TRANSLATE_MAX_CHARS
  const canRun = runnable(state) && phase !== 'running' && !noProvider
  const run = () => canRun && void session.submit()
  const { mode, analysis } = state
  const canAnalyze = analyzable(state) && analysis.phase !== 'running' && !noProvider
  const analyze = () => canAnalyze && void session.analyze()
  const overAnalysis = over <= 0 && text.trim().length > ANALYZE_MAX_CHARS

  const name = (tag: string) => languageLabel(tag, i18n.language)
  const sourceLabel =
    source !== 'auto'
      ? name(source)
      : detected
        ? t('translator.detected', { language: name(detected) })
        : t('translator.detect')

  const loading = (testId: string, cancel: () => void) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-sm">{t('translator.loading')}</span>
        <Button size="sm" variant="outline" data-testid={testId} onClick={cancel}>
          {t('translator.cancel')}
        </Button>
      </div>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-24 w-full rounded-xl" />
      ))}
    </div>
  )

  const results = noProvider ? (
    <Message
      title={t('translator.noProviderTitle')}
      body={t('translator.noProviderBody')}
      action={
        <Button size="sm" data-testid="translate-setup" onClick={onSettings}>
          {t('translator.setup')}
        </Button>
      }
    />
  ) : mode === 'analyze' ? (
    analysis.phase === 'running' ? (
      loading('analysis-cancel', session.cancelAnalysis)
    ) : analysis.phase === 'error' &&
      analysis.error &&
      analysis.error !== 'NO_PROVIDER' &&
      analysis.error !== 'CANCELLED' ? (
      <ErrorState
        code={analysis.error}
        detail={analysis.detail}
        onRetry={() => void session.analyze()}
        onSettings={onSettings}
      />
    ) : analysis.phase === 'done' && analysis.result && analysis.ran ? (
      <AnalysisView reply={analysis.result} text={analysis.ran.text} compact={compact} />
    ) : compact ? null : (
      <Message
        title={t('translator.analysis.emptyTitle')}
        body={t('translator.analysis.emptyBody')}
      />
    )
  ) : phase === 'running' ? (
    loading('translate-cancel', session.cancel)
  ) : phase === 'error' &&
    state.error &&
    state.error !== 'NO_PROVIDER' &&
    state.error !== 'CANCELLED' ? (
    <ErrorState
      code={state.error}
      detail={state.errorDetail}
      onRetry={() => void session.submit()}
      onSettings={onSettings}
    />
  ) : phase === 'done' && result && ran ? (
    <ResultView reply={result} ran={ran} />
  ) : compact ? null : (
    <Message title={t('translator.emptyTitle')} body={t('translator.emptyBody')} />
  )

  return (
    <div
      className="@container space-y-3"
      onKeyDown={(e) => {
        const action = resolve(['translate'], e.nativeEvent)?.id
        if (action === 'translate.run') {
          e.preventDefault()
          run()
        } else if (action === 'translate.analyze') {
          e.preventDefault()
          analyze()
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <LanguageButton
          testId="translate-from"
          title={t('translator.from')}
          value={source}
          label={sourceLabel}
          auto={t('translator.detect')}
          open={picking === 'source'}
          onOpenChange={(o) => setPicking(o ? 'source' : null)}
          onSelect={(v) => void session.setSource(v)}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          data-testid="translate-swap"
          aria-label={t('translator.swap')}
          title={t('translator.swap')}
          disabled={!session.canSwap() || phase === 'running'}
          onClick={session.swap}
        >
          <ArrowLeftRight className="rtl:-scale-x-100" />
        </Button>
        <LanguageButton
          testId="translate-to"
          title={t('translator.to')}
          value={target}
          label={name(target)}
          open={picking === 'target'}
          onOpenChange={(o) => setPicking(o ? 'target' : null)}
          onSelect={session.setTarget}
        />
        {actions && <span className="ms-auto flex items-center gap-2">{actions}</span>}
      </div>

      <div
        className={cn(
          'grid grid-cols-1 items-start gap-4',
          !compact && !stacked && '@2xl:grid-cols-2',
        )}
      >
        <div className="flex min-w-0 flex-col gap-2">
          <Textarea
            autoFocus
            dir="auto"
            data-testid="translate-text"
            aria-label={t('translator.input')}
            aria-invalid={over > 0 || undefined}
            aria-describedby={over > 0 ? `${ids}-over` : undefined}
            placeholder={t('translator.placeholder')}
            value={text}
            onChange={(e) => session.setText(e.target.value)}
            onSelect={(e) =>
              setSelection({
                start: e.currentTarget.selectionStart,
                end: e.currentTarget.selectionEnd,
              })
            }
            className={cn('field-sizing-fixed resize-none', compact ? 'h-24' : 'h-40')}
          />
          {picked ? (
            <Button
              variant="outline"
              size="sm"
              data-testid="translate-lookup"
              className="h-auto max-w-full self-start py-1.5 text-start whitespace-normal"
              onClick={() => lookup!(picked.word, sentenceAround(text, picked.at), dictionary!)}
            >
              <BookOpen />
              {t('dict.lookupWord', { word: picked.word })}
            </Button>
          ) : (
            dictionary &&
            lookup &&
            text.trim() && (
              <p className="text-muted-foreground text-xs">{t('translator.wordsHint')}</p>
            )
          )}
          {state.draft && (
            <Button
              variant="link"
              size="xs"
              data-testid="translate-restore"
              className="self-start px-0"
              onClick={session.restoreDraft}
            >
              <Undo2 />
              {t('translator.restoreDraft')}
            </Button>
          )}
          {unsure && (
            <div
              role="status"
              data-testid="translate-unsure"
              className="border-warning bg-warning-soft text-warning-soft-foreground flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm"
            >
              <AlertTriangle aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">{t('translator.unsure')}</span>
              <Button size="xs" variant="outline" onClick={() => setPicking('source')}>
                {t('translator.chooseLanguage')}
              </Button>
            </div>
          )}
          {detected && (
            <Button
              variant="link"
              size="xs"
              className="self-start px-0"
              onClick={() => setPicking('source')}
            >
              {t('translator.changeDetected')}
            </Button>
          )}
          {over > 0 && (
            <p id={`${ids}-over`} role="alert" className="text-destructive text-sm">
              {t('translator.tooLong', { over })}
            </p>
          )}
          {overAnalysis && (
            <p data-testid="analysis-too-long" className="text-muted-foreground text-xs">
              {t('translator.analysis.tooLong', { max: ANALYZE_MAX_CHARS.toLocaleString() })}
            </p>
          )}
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t('translator.context')}
            <Input
              dir="auto"
              data-testid="translate-context"
              placeholder={t('translator.contextPlaceholder')}
              maxLength={TRANSLATE_CONTEXT_MAX_CHARS}
              value={state.context}
              onChange={(e) => session.setContext(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'text-xs tabular-nums',
                over > 0 ? 'text-destructive font-semibold' : 'text-muted-foreground',
              )}
            >
              {t('translator.count', { count: text.trim().length })}
            </span>
            <span className="ms-auto flex items-center gap-2">
              <Button
                size="sm"
                variant={mode === 'analyze' ? 'default' : 'outline'}
                data-testid="translate-analyze"
                disabled={!canAnalyze}
                title={t('translator.analysis.shortcutHint')}
                onClick={analyze}
              >
                {t('translator.analysis.run')}
              </Button>
              <Button
                size="sm"
                variant={mode === 'analyze' ? 'outline' : 'default'}
                data-testid="translate-run"
                disabled={!canRun}
                title={t('translator.shortcutHint')}
                onClick={run}
              >
                {t(correcting ? 'translator.runCorrect' : 'translator.run')}
              </Button>
            </span>
          </div>
          {correcting && mode === 'translate' && (
            <p
              data-testid="translate-correcting"
              className="bg-primary-soft rounded-md p-2 text-sm"
            >
              {t('translator.correcting')}
            </p>
          )}
        </div>
        <div className="min-w-0">{results}</div>
      </div>
      <LiveRegion visuallyHidden>
        {phase === 'running' || analysis.phase === 'running' ? t('translator.loading') : ''}
        {mode === 'translate' && phase === 'done' && correcting ? t('translator.correcting') : ''}
        {mode === 'analyze' && analysis.phase === 'done' ? t('translator.analysis.ready') : ''}
      </LiveRegion>
    </div>
  )
}
