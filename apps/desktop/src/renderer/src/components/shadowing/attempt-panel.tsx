import { Loader2, Mic, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PronunciationResult } from '@engclaw/ipc-contract'
import type { WordPlayback } from '@/components/practice-result'
import { PronunciationResultSections, ResultSection } from '@/components/result-sidebar'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { accuracyScore, type IntonationState } from '@/lib/intonation'
import type { AttemptState } from '@/lib/use-segment-attempt'
import { DownloadModelsButton } from '@/components/download-models'
import { IntonationBody } from './intonation-section'

function FullResult({
  result,
  text,
  intonation,
  onPlay,
  replaying,
  wordPlayback,
  onRetry,
}: {
  result: PronunciationResult
  text: string
  intonation: IntonationState | null
  onPlay: () => void
  replaying: boolean
  wordPlayback?: Omit<WordPlayback, 'spans'>
  onRetry: () => void
}) {
  const { t } = useTranslation()
  return (
    <PronunciationResultSections
      result={result}
      text={text}
      onPlay={onPlay}
      replaying={replaying}
      wordPlayback={wordPlayback && { ...wordPlayback, spans: result.word_audio_spans }}
      onRetry={onRetry}
      testId="shadowing-attempt-result"
      afterSummary={
        <ResultSection title={t('screens.shadowing.attempt.accuracy')}>
          <p className="text-2xl font-semibold tabular-nums" data-testid="shadowing-accuracy-score">
            {accuracyScore(result.differences.word_error_rate)}
            <span className="text-muted-foreground text-sm font-normal"> / 100</span>
          </p>
          <p className="text-muted-foreground text-sm">
            {t('screens.shadowing.attempt.detected')}{' '}
            <span className="text-foreground" data-testid="shadowing-detected">
              {result.differences.transcribe.toLowerCase() || '…'}
            </span>
          </p>
        </ResultSection>
      }
      beforePitch={
        <ResultSection title={t('screens.shadowing.attempt.fluency')}>
          <IntonationBody state={intonation} />
        </ResultSection>
      }
    />
  )
}

/** Sidebar tab: record at the shown sentence and read the full pronunciation result. */
export function AttemptPanel({
  state,
  intonation,
  text,
  best,
  disabled,
  onToggleRecord,
  onPlay,
  replaying,
  wordPlayback,
  onRetry,
  onDownloadModels,
}: {
  state: AttemptState
  intonation: IntonationState | null
  text: string
  best: number | null
  disabled: boolean
  onToggleRecord: () => void
  onPlay: () => void
  replaying: boolean
  wordPlayback?: Omit<WordPlayback, 'spans'>
  onRetry: () => void
  onDownloadModels: () => void
}) {
  const { t } = useTranslation()
  const recording = state.phase === 'recording'
  const analyzing = state.phase === 'analyzing'
  const starting = state.phase === 'starting'
  return (
    <div
      className={cn(
        'min-h-full space-y-4',
        state.phase !== 'result' && 'flex flex-col justify-center',
      )}
      data-testid="shadowing-attempt"
      data-phase={state.phase}
    >
      {state.phase !== 'result' && (
        <div className="flex flex-col items-center gap-2 py-2">
          <Button
            variant={recording ? 'live' : 'default'}
            // Not `disabled` while starting, so the button keeps focus and Space can then stop.
            disabled={(disabled || analyzing) && !starting}
            aria-disabled={starting || undefined}
            aria-pressed={recording}
            aria-label={t(
              analyzing
                ? 'screens.shadowing.attempt.analyzing'
                : recording
                  ? 'screens.shadowing.attempt.stop'
                  : starting
                    ? 'ds.recorder.starting'
                    : 'screens.shadowing.attempt.record',
            )}
            data-testid="shadowing-attempt-record"
            onClick={starting ? undefined : onToggleRecord}
            className="size-16 rounded-full shadow-md [&_svg:not([class*='size-'])]:size-7"
          >
            {analyzing || starting ? (
              <Loader2 className="motion-safe:animate-spin" />
            ) : recording ? (
              <Square />
            ) : (
              <Mic />
            )}
          </Button>
          <p role="status" className="text-muted-foreground text-center text-sm">
            {t(
              analyzing
                ? 'screens.shadowing.attempt.analyzing'
                : recording
                  ? 'screens.shadowing.attempt.stop'
                  : starting
                    ? 'ds.recorder.starting'
                    : 'screens.shadowing.attempt.idle',
            )}
          </p>
          {best !== null && state.phase === 'idle' && (
            <p className="text-muted-foreground text-sm tabular-nums">
              {t('screens.shadowing.attempt.best', { score: Math.round(best) })}
            </p>
          )}
        </div>
      )}
      {state.phase === 'error' && (
        <Alert
          variant={state.kind === 'model' ? 'default' : 'error'}
          className={cn(
            'space-y-2',
            state.kind === 'model' ? 'border-warning' : 'border-destructive',
          )}
        >
          <p role="alert" data-testid="shadowing-attempt-error" className="font-medium">
            {t(
              state.kind === 'mic'
                ? 'screens.shadowing.attempt.mic'
                : state.kind === 'model'
                  ? 'screens.shadowing.attempt.missing'
                  : 'screens.shadowing.attempt.failed',
            )}
          </p>
          {state.detail && (
            <p
              data-testid="shadowing-attempt-error-detail"
              className="text-muted-foreground text-sm break-words"
            >
              {state.detail}
            </p>
          )}
          {state.kind === 'model' ? (
            <DownloadModelsButton testId="shadowing-download-models" onClick={onDownloadModels} />
          ) : (
            <Button size="sm" variant="outline" onClick={onRetry}>
              {t('practice.retry')}
            </Button>
          )}
        </Alert>
      )}
      {state.phase === 'result' && (
        <FullResult
          result={state.result}
          text={text}
          intonation={intonation}
          onPlay={onPlay}
          replaying={replaying}
          wordPlayback={wordPlayback}
          onRetry={onRetry}
        />
      )}
    </div>
  )
}
