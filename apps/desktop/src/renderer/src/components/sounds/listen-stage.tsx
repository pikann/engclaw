import { useEffect, useRef, useState } from 'react'
import { Check, Loader2, Volume2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { listenScore, type SoundRun, type SoundRunEvent } from '@engclaw/game'
import { DownloadModelsButton, useModelDownload } from '@/components/download-models'
import { ResultSection } from '@/components/result-sidebar'
import { ChapterPanes, EmptyResult } from '@/components/sounds/chapter-chrome'
import { Button } from '@/components/ui/button'
import { AttemptFeedbackChip } from '@/components/ui/game'
import { useSpeech } from '@/lib/use-speech'
import { cn } from '@/lib/utils'

/** One circle per round: a tick or a cross once answered. */
export function ListenTracker({ run }: { run: SoundRun }) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-2">
      <ol
        aria-label={t('ipaLearning.listenTotal', {
          count: listenScore(run),
          total: run.rounds.length,
        })}
        className="flex items-center gap-2"
      >
        {run.rounds.map((_, i) => {
          const answer = run.answers[i]
          const state =
            answer === undefined
              ? i === run.answers.length
                ? 'current'
                : 'empty'
              : answer
                ? 'correct'
                : 'wrong'
          return (
            <li
              key={i}
              data-state={state}
              className={cn(
                'flex size-5 items-center justify-center rounded-full border-2',
                state === 'correct' && 'border-success bg-success text-success-foreground',
                state === 'wrong' && 'border-destructive text-destructive',
                state === 'empty' && 'border-input',
                state === 'current' &&
                  'border-primary bg-primary-soft motion-safe:animate-pulse-soft',
              )}
            >
              {state === 'correct' && <Check aria-hidden="true" className="size-3" />}
              {state === 'wrong' && <X aria-hidden="true" className="size-3" />}
              <span className="sr-only">{t(`ipaLearning.slot.${state}`, { index: i + 1 })}</span>
            </li>
          )
        })}
      </ol>
      <span className="text-sm tabular-nums" aria-hidden="true">
        {run.answers.length}/{run.rounds.length}
      </span>
    </div>
  )
}

/** Ear training: one word of a near-identical pair plays, the learner says which it was. */
export function ListenStage({
  run,
  send,
}: {
  run: SoundRun
  send: (event: SoundRunEvent) => void
}) {
  const { t } = useTranslation()
  const { active, error, play, stop, replay } = useSpeech()
  const download = useModelDownload(replay)
  // An answered round stays on screen until the learner moves on.
  const [reviewing, setReviewing] = useState(false)
  const [choice, setChoice] = useState<0 | 1 | null>(null)
  // The round whose word has been heard: a new round starts unanswerable.
  const [heardRound, setHeardRound] = useState<number | null>(null)
  const index = Math.max(0, run.answers.length - (reviewing ? 1 : 0))
  const round = run.rounds[Math.min(index, run.rounds.length - 1)]!
  const target = round.words[round.answer]
  const right = reviewing && run.answers[index] === true
  const last = run.answers.length === run.rounds.length

  const heard = heardRound === index
  useEffect(() => {
    if (active?.phase === 'playing' && active.key === `round-${index}`) setHeardRound(index)
  }, [active, index])

  // Each new round plays itself once.
  const playRef = useRef(play)
  playRef.current = play
  useEffect(() => {
    if (reviewing) return
    const timer = setTimeout(() => void playRef.current(`round-${index}`, target), 250)
    return () => clearTimeout(timer)
  }, [index, target, reviewing])

  const answer = (picked: 0 | 1): void => {
    stop()
    setChoice(picked)
    setReviewing(true)
    send({ type: 'answer', choice: picked })
  }

  const next = (): void => {
    stop()
    if (last) return send({ type: 'to-say' })
    setChoice(null)
    setReviewing(false)
  }

  return (
    <ChapterPanes
      testId="sound-listen"
      label={t('ipaLearning.answers')}
      side={
        run.answers.length === 0 ? (
          <EmptyResult>{t('ipaLearning.listenHint')}</EmptyResult>
        ) : (
          <ResultSection title={t('ipaLearning.answers')}>
            <ol className="space-y-2" data-testid="sound-answers">
              {run.answers.map((correct, i) => {
                const r = run.rounds[i]!
                return (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
                  >
                    <span lang="en" className="font-medium">
                      {r.words[r.answer]}
                    </span>
                    <span
                      className={cn(
                        'flex items-center gap-1.5',
                        correct ? 'text-success-soft-foreground' : 'text-destructive',
                      )}
                    >
                      {correct ? (
                        <Check aria-hidden="true" className="size-4" />
                      ) : (
                        <X aria-hidden="true" className="size-4" />
                      )}
                      {t(correct ? 'screens.game.correct' : 'ipaLearning.missed')}
                    </span>
                  </li>
                )
              })}
            </ol>
          </ResultSection>
        )
      }
    >
      <div className="bg-card border-input space-y-4 rounded-xl border p-5">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold">{t('ipaLearning.listenTitle')}</h3>
          <p className="text-muted-foreground text-sm tabular-nums" data-testid="sound-round">
            {t('ipaLearning.round', { n: index + 1, total: run.rounds.length })}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          data-testid="sound-play"
          data-playback={active?.phase ?? 'idle'}
          onClick={() => void play(`round-${index}`, target)}
        >
          {active?.phase === 'loading' ? <Loader2 className="animate-spin" /> : <Volume2 />}
          {t('ipaLearning.playWord')}
        </Button>
        {error && (
          <div className="space-y-2">
            <p role="alert" className="text-destructive text-sm" data-testid="speech-error">
              {t(error === 'modelMissing' ? 'reference.modelMissing' : 'reference.failed')}
            </p>
            {error === 'modelMissing' && (
              <DownloadModelsButton testId="speech-download-models" onClick={download.open} />
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {round.words.map((word, i) => {
            const correct = reviewing && i === round.answer
            const wrong = reviewing && i === choice && i !== round.answer
            return (
              <button
                key={word}
                type="button"
                data-testid={`sound-choice-${i}`}
                data-result={correct ? 'correct' : wrong ? 'wrong' : undefined}
                disabled={reviewing || !heard}
                onClick={() => answer(i as 0 | 1)}
                className={cn(
                  'flex min-h-20 items-center justify-center gap-2 rounded-xl border p-3 text-2xl font-semibold',
                  !reviewing &&
                    'border-input enabled:hover:bg-primary-soft disabled:text-muted-foreground',
                  reviewing && !correct && !wrong && 'text-muted-foreground',
                  correct && 'border-success bg-success-soft text-success-soft-foreground',
                  wrong &&
                    'border-destructive bg-destructive-soft text-destructive-soft-foreground',
                )}
              >
                <span lang="en">{word}</span>
                {correct && (
                  <>
                    <Check aria-hidden="true" className="size-5" />
                    <span className="sr-only">{t('ipaLearning.rightAnswer')}</span>
                  </>
                )}
                {wrong && (
                  <>
                    <X aria-hidden="true" className="size-5" />
                    <span className="sr-only">{t('ipaLearning.yourAnswer')}</span>
                  </>
                )}
              </button>
            )
          })}
        </div>
        {reviewing && (
          <div className="flex flex-wrap gap-2">
            {round.words.map((word, i) => (
              <Button
                key={word}
                size="sm"
                variant="ghost"
                data-testid={`sound-compare-${i}`}
                onClick={() => void play(`compare-${index}-${i}`, word)}
              >
                <Volume2 />
                {t('englishGuide.hearWord', { word })}
              </Button>
            ))}
          </div>
        )}
      </div>
      {reviewing && (
        <div className="flex flex-col items-center gap-3" data-testid="sound-feedback">
          <AttemptFeedbackChip
            correct={right}
            text={t(right ? 'ipaLearning.listenRight' : 'ipaLearning.listenWrong', {
              word: target,
            })}
          />
          <Button data-testid="sound-next" autoFocus onClick={next}>
            {t(last ? 'ipaLearning.startSpeaking' : 'ipaLearning.next')}
          </Button>
        </div>
      )}
      {download.dialog}
    </ChapterPanes>
  )
}
