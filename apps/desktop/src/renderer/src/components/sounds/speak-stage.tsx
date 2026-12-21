import { useEffect, useState } from 'react'
import { AlertTriangle, MicOff, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  canSkip,
  checkSound,
  judgeLine,
  lineDone,
  type Sound,
  type SoundCheck,
  type SoundRun,
  type SoundRunEvent,
  type Verdict,
} from '@engclaw/game'
import type { PhonemizeResult } from '@engclaw/ipc-contract'
import { HearReference } from '@/components/hear-reference'
import { ModelDownloadDialog } from '@/components/model-download-dialog'
import { MouthPanel } from '@/components/mouth-panel'
import { RecordButton } from '@/components/record-button'
import { PronunciationResultSections } from '@/components/result-sidebar'
import { ChapterPanes, EmptyResult } from '@/components/sounds/chapter-chrome'
import { useSoundTip } from '@/components/sounds/sound-text'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ClickableText } from '@/components/ui/clickable-text'
import { AttemptFeedbackChip } from '@/components/ui/game'
import { formatTimer } from '@/lib/practice'
import { notifyStarMoment } from '@/lib/star-prompt'
import { useMouthPlayback } from '@/lib/use-mouth-playback'
import { useTake, type Take } from '@/lib/use-take'
import { cn } from '@/lib/utils'

/** Records a finished analysis in the practice history; a storage failure never blocks the run. */
async function saveToHistory(text: string, { result, samples }: Take): Promise<void> {
  try {
    await window.engclaw.history.save({
      mode: 'sentence',
      text,
      language: result.language,
      voice: result.voice,
      score: result.score,
      errors: result.differences.errors.map((e) => ({
        word: e.word,
        expected: e.expected,
        actual: e.actual,
        confidence: e.confidence,
      })),
      audio: samples,
    })
    notifyStarMoment(result.score)
  } catch (e) {
    console.error('[history] save failed', e)
  }
}

/** The line with each word's sounds under it; the chapter's sound is picked out. */
function Line({
  text,
  phone,
  missed,
  large,
}: {
  text: string
  phone: string
  /** Word positions where the sound was missed in the last recording. */
  missed: readonly number[]
  large: boolean
}) {
  const [words, setWords] = useState<{ text: string; phones: PhonemizeResult['words'] } | null>(
    null,
  )
  useEffect(() => {
    let live = true
    void window.engclaw.inference
      .phonemize({ text, language: 'en' })
      .then((r) => live && r.ok && setWords({ text, phones: r.value.words }))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [text])
  const written = text.split(/\s+/)
  const phones =
    words?.text === text && words.phones.length === written.length ? words.phones : null
  return (
    <p className="flex flex-wrap items-start gap-x-3 gap-y-3" data-testid="sound-line">
      {written.map((word, i) => (
        <span key={i} className="flex flex-col gap-1">
          <span
            className={cn(
              'font-semibold',
              large ? 'text-4xl leading-snug' : 'text-2xl',
              missed.includes(i) && 'bg-destructive-soft rounded',
            )}
            data-missed={missed.includes(i) || undefined}
          >
            <ClickableText text={word} />
          </span>
          <span className={cn('min-h-7', large ? 'text-lg' : 'text-base')} lang="en-fonipa">
            {phones?.[i]?.phones.map((p, k) => (
              <span
                key={k}
                data-target={p === phone || undefined}
                className={cn(
                  p === phone
                    ? 'bg-primary-soft text-primary rounded px-0.5 font-semibold underline underline-offset-4'
                    : 'text-muted-foreground',
                )}
              >
                {p}
              </span>
            ))}
          </span>
        </span>
      ))}
    </p>
  )
}

interface Feedback {
  line: string
  verdict: Verdict
  check: SoundCheck
  take: Take
}

/** Words one at a time, then the boss sentence: each passes when the chapter's sound is heard. */
export function SpeakStage({
  sound,
  run,
  send,
}: {
  sound: Sound
  run: SoundRun
  send: (event: SoundRunEvent) => void
}) {
  const { t } = useTranslation()
  const tip = useSoundTip(sound)
  const boss = run.stage === 'boss'
  const line = boss ? sound.sentence : run.queue[0]!
  const done = lineDone(run)
  const [last, setLast] = useState<Feedback | null>(null)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const feedback = last?.line === line ? last : null
  const mouth = useMouthPlayback()

  const take = useTake(
    line,
    (next) => {
      const check = checkSound(next.result, sound.phone)
      const verdict = judgeLine(boss ? 'sentence' : 'word', next.result.score, check)
      setLast({ line, verdict, check, take: next })
      send({ type: 'attempt', verdict, score: next.result.score })
      void saveToHistory(line, next)
    },
    () => setDownloadOpen(true),
  )

  const recording = take.phase === 'recording'
  const analyzing = take.phase === 'analyzing'
  const busy = recording || analyzing || take.phase === 'starting'
  const shown = analyzing ? null : feedback
  const nextLine = (): void => {
    take.silence()
    setLast(null)
    send({ type: 'advance' })
  }

  const message = (f: Feedback): string => {
    if (f.verdict === 'passed') return t('ipaLearning.said', { sound: sound.ipa })
    if (f.verdict === 'unclear') return t('ipaLearning.unclear', { sound: sound.ipa })
    if (boss && f.check.total > 1)
      return t('ipaLearning.sentenceMiss', {
        sound: sound.ipa,
        hits: f.check.hits,
        total: f.check.total,
      })
    return f.check.heardInstead
      ? t('ipaLearning.soundedLike', { sound: sound.ipa, heard: f.check.heardInstead })
      : t('ipaLearning.notHeard', { sound: sound.ipa })
  }

  return (
    <ChapterPanes
      testId={boss ? 'sound-boss' : 'sound-say'}
      label={t('screens.game.result')}
      side={
        shown ? (
          <div className="space-y-4" data-testid="sound-feedback">
            <div className="flex flex-wrap items-center gap-3">
              <AttemptFeedbackChip
                correct={shown.verdict === 'passed'}
                text={t(
                  shown.verdict === 'passed' ? 'screens.game.correct' : 'screens.game.tryAgain',
                )}
              />
              <span className="text-sm tabular-nums" data-testid="sound-score">
                {t('screens.game.lastAttempt', { score: Math.round(shown.take.result.score) })}
              </span>
            </div>
            <div className="bg-card border-input space-y-1 rounded-xl border p-4">
              <p className="font-semibold" data-verdict={shown.verdict}>
                {message(shown)}
              </p>
              {shown.verdict === 'sound' && (
                <p className="text-sm" lang={tip.language}>
                  {tip.text}
                </p>
              )}
              <div className="pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="sound-replay"
                  onClick={() => take.replay(shown.take.samples)}
                >
                  <Play />
                  {t('result.replay')}
                </Button>
              </div>
            </div>
            <PronunciationResultSections
              result={shown.take.result}
              text={line}
              onPlay={() => take.replay(shown.take.samples)}
              onRetry={() => void take.start()}
              testId="sound-details"
            />
          </div>
        ) : (
          !analyzing && (
            <EmptyResult>
              {t(boss ? 'ipaLearning.bossHint' : 'ipaLearning.sayHint', { sound: sound.ipa })}
            </EmptyResult>
          )
        )
      }
    >
      <div className="bg-card border-input space-y-3 rounded-xl border p-5">
        <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {t(boss ? 'ipaLearning.bossTitle' : 'ipaLearning.sayTitle')}
        </h3>
        <Line
          text={line}
          phone={sound.phone}
          missed={shown?.verdict === 'sound' ? shown.check.missedWords : []}
          large={!boss}
        />
        <HearReference
          key={line}
          text={line}
          speedControls={boss}
          disabled={recording}
          onPlaybackStart={(clip) => {
            take.silence()
            mouth.onPlaybackStart(clip)
          }}
          onPlaybackStop={mouth.onPlaybackStop}
        />
        <MouthPanel
          key={`mouth-${line}`}
          text={line}
          playback={mouth.playback}
          disabled={recording}
        />
      </div>
      {take.mic && (
        <Alert
          className="border-destructive bg-destructive-soft text-destructive-soft-foreground flex flex-wrap items-center gap-3"
          data-testid="sound-error"
        >
          <MicOff aria-hidden="true" className="size-4 shrink-0" />
          <span className="flex-1">{take.mic.message}</span>
          <Button size="sm" onClick={() => void take.start()}>
            {t('practice.retry')}
          </Button>
        </Alert>
      )}
      {take.failed && (
        <Alert
          className="border-warning bg-warning-soft text-warning-soft-foreground flex items-center gap-3"
          data-testid="sound-error"
        >
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
          <span className="flex-1">{t('screens.game.analysisFailed')}</span>
          <Button size="sm" onClick={take.retry}>
            {t('practice.retry')}
          </Button>
        </Alert>
      )}
      {(!done || busy) && (
        <div className="flex justify-center">
          <RecordButton
            recording={recording}
            starting={take.phase === 'starting'}
            level={take.level}
            timer={formatTimer(take.seconds)}
            disabled={!!take.mic || analyzing || take.phase === 'starting'}
            startTestId="sound-record"
            stopTestId="sound-stop"
            onStart={() => void take.start()}
            onStop={() => void take.stop()}
          />
        </div>
      )}
      {analyzing && (
        <p
          role="status"
          className="text-muted-foreground text-center text-sm"
          data-testid="sound-analyzing"
        >
          {t('screens.game.analyzing')}
        </p>
      )}
      <div className="flex justify-center gap-2">
        {done && !busy && (
          <Button size="lg" data-testid="sound-next" autoFocus onClick={nextLine}>
            {t(boss ? 'ipaLearning.finish' : 'ipaLearning.next')}
          </Button>
        )}
        {canSkip(run) && !busy && (
          <Button
            variant="outline"
            size="sm"
            data-testid="sound-later"
            onClick={() => {
              setLast(null)
              send({ type: 'later' })
            }}
          >
            {t('ipaLearning.later')}
          </Button>
        )}
      </div>
      <ModelDownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        onReady={() => {
          setDownloadOpen(false)
          take.retry()
        }}
      />
    </ChapterPanes>
  )
}
