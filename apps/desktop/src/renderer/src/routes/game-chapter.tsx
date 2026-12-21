import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useBlocker, useNavigate, useParams } from 'react-router'
import { AddCardButton } from '@/components/flashcards/card-dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { AlertTriangle, MicOff, X } from 'lucide-react'
import {
  addAttempt,
  correctCount,
  evaluateAttempt,
  isPassed,
  newRun,
  runResult,
  isNewBest,
  REQUIRED_CORRECT,
  totalAttempts,
  type Attempt,
  type ChapterRun,
  type RunResult,
} from '@engclaw/game'
import type { GameChapter, GameProgressEntry, PronunciationResult } from '@engclaw/ipc-contract'
import { ChapterAsk } from '@/components/chapter-ask'
import { ExamplesPanel, TargetAudioActions } from '@/components/game-learning-aids'
import { ModelDownloadDialog } from '@/components/model-download-dialog'
import { MouthPanel } from '@/components/mouth-panel'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ClickableText } from '@/components/ui/clickable-text'
import { ChapterResultCard } from '@/components/game-result-card'
import { AttemptFeedbackChip, AttemptTracker, StarRating } from '@/components/ui/game'
import { RecordButton } from '@/components/record-button'
import {
  PronunciationResultSections,
  ResultSidebar,
  ResultSidebarBody,
} from '@/components/result-sidebar'
import {
  classifyMicError,
  playPcm,
  micGuidance,
  Recorder as MicRecorder,
  type MicErrorReason,
} from '@/lib/audio'
import { formatTimer } from '@/lib/practice'
import { summarizeAttempt, type ChapterAttemptSummary } from '@/lib/ask-agent'
import {
  clearChapterSnapshot,
  peekChapterSnapshot,
  saveChapterSnapshot,
} from '@/lib/chapter-session'
import { prefetchSpeech } from '@/lib/speech'
import { useChapterAsk } from '@/lib/use-ask-agent'
import { notifyStarMoment } from '@/lib/star-prompt'
import { useMouthPlayback } from '@/lib/use-mouth-playback'

type Chapter = NonNullable<GameChapter['chapter']>
type Phase = 'idle' | 'recording' | 'analyzing'
interface Last {
  attempt: Attempt
  result: PronunciationResult
  samples: Float32Array
}

const platformOf = (p: string): string =>
  /mac/i.test(p) ? 'darwin' : /win/i.test(p) ? 'win32' : 'linux'

export function GameChapterPage() {
  const { order: param } = useParams()
  const order = Number(param)
  const { t } = useTranslation()
  const [data, setData] = useState<GameChapter | null>(null)
  useEffect(() => {
    setData(null)
    if (Number.isInteger(order) && order >= 1)
      void window.engclaw.game.chapter({ order }).then(setData)
    else setData({ chapter: null, total: 0, unlocked: false, best: null })
  }, [order])

  if (!data) return <p role="status">{t('screens.game.loadingChapter')}</p>
  if (!data.chapter)
    return (
      <section className="mx-auto max-w-2xl space-y-3" data-testid="game-not-found">
        <p>{t('screens.game.chapterNotFound')}</p>
        <Button asChild variant="outline">
          <Link to="/game">{t('screens.game.backMap')}</Link>
        </Button>
      </section>
    )
  if (!data.unlocked)
    return (
      <section className="mx-auto max-w-2xl space-y-3 p-6" data-testid="game-locked">
        <p>{t('screens.game.chapterLocked', { n: data.chapter.order - 1 })}</p>
        <Button asChild variant="outline">
          <Link to="/game">{t('screens.game.backMap')}</Link>
        </Button>
      </section>
    )
  return (
    <ChapterPlay key={data.chapter.id} chapter={data.chapter} total={data.total} best={data.best} />
  )
}

/** Records a finished analysis in the practice history; a storage failure never blocks the run. */
async function saveToHistory(
  text: string,
  r: PronunciationResult,
  samples: Float32Array,
  setId?: number,
) {
  try {
    await window.engclaw.history.save({
      mode: 'sentence',
      text,
      language: r.language,
      voice: r.voice,
      score: r.score,
      errors: r.differences.errors.map((e) => ({
        word: e.word,
        expected: e.expected,
        actual: e.actual,
        confidence: e.confidence,
      })),
      audio: samples,
      ...(setId !== undefined ? { setId } : {}),
    })
    notifyStarMoment(r.score)
  } catch (e) {
    console.error('[history] save failed', e)
  }
}

/** A best result, wherever it is kept: a main-game chapter or a card in a set. */
export type GameBest = Omit<GameProgressEntry, 'order'>
export interface GameOutcome {
  previous: GameBest | null
  progress: GameBest
  improved: boolean
}
/** What a run practises: a chapter of the main game or a flashcard. */
export interface GameTarget {
  /** Keeps the run when "Ask the agent" leaves the screen and comes back. */
  key: string
  text: string
  type: 'word' | 'phrase' | 'idiom'
  ipa: string
  meaning: string
  examples: string[]
}
export interface GameResultProps {
  run: RunResult
  previous: GameBest | null
  newBest: boolean
  onReplay: () => void
}

function ChapterPlay({
  chapter,
  total,
  best,
}: {
  chapter: Chapter
  total: number
  best: GameProgressEntry | null
}) {
  const { t } = useTranslation()
  const target = useMemo(() => ({ ...chapter, key: chapter.id }), [chapter])
  return (
    <PronunciationGame
      target={target}
      title={t('screens.game.chapterTitle', {
        n: chapter.order,
        type: t(`screens.game.type.${chapter.type}`),
      })}
      leaveTo="/game"
      best={best}
      addCard
      record={(result) => window.engclaw.game.record({ order: chapter.order, ...result })}
      nextTexts={async () => {
        const next = await window.engclaw.game.chapter({ order: chapter.order + 1 })
        return next.chapter ? [next.chapter.text, ...next.chapter.examples] : null
      }}
      renderResult={(r) => (
        <ChapterResultCard
          order={chapter.order}
          hasNext={chapter.order < total}
          run={r.run}
          previous={r.previous}
          newBest={r.newBest}
          onReplay={r.onReplay}
        />
      )}
    />
  )
}

/**
 * The pronunciation game's run screen: say the target until it is right five times, with the
 * learning aids beside it. The main game and flashcard sets (ENGC-275) give it their target and
 * keep the result their own way.
 */
export function PronunciationGame({
  target: chapter,
  title,
  leaveTo,
  best: storedBest,
  record,
  nextTexts,
  renderResult,
  addCard = false,
  setId,
}: {
  target: GameTarget
  title: string
  /** Where the close button goes. */
  leaveTo: string
  best: GameBest | null
  /** Keeps a passed run; resolves to the stored best before and after it. */
  record: (result: RunResult) => Promise<GameOutcome>
  /** Texts of what comes next, to have their speech ready. */
  nextTexts?: () => Promise<string[] | null>
  renderResult: (props: GameResultProps) => ReactNode
  /** Offers "Add to flashcards" for the target. */
  addCard?: boolean
  /** Tags the practice history with the flashcard set played. */
  setId?: number
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const restored = useRef(peekChapterSnapshot(chapter.key)).current
  const [run, setRun] = useState<ChapterRun>(restored?.run ?? newRun)
  const [last, setLast] = useState<Last | null>(restored?.last ?? null)
  const [summaries, setSummaries] = useState<ChapterAttemptSummary[]>(restored?.summaries ?? [])
  const [phase, setPhase] = useState<Phase>('idle')
  const [seconds, setSeconds] = useState(0)
  const [level, setLevel] = useState(0)
  const [mic, setMic] = useState<{ reason: MicErrorReason; message: string } | null>(null)
  const [failed, setFailed] = useState(false)
  const [best, setBest] = useState(restored?.best ?? storedBest)
  const [outcome, setOutcome] = useState<GameOutcome | null>(restored?.outcome ?? null)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const playing = useRef<{ stop: () => void } | null>(null)
  const recorder = useRef<MicRecorder | null>(null)
  const [starting, setStarting] = useState(false)
  const levelRef = useRef(0)
  const requestId = useRef<string | null>(null)
  const pending = useRef<Float32Array | null>(null)
  const passed = isPassed(run)
  const correct = correctCount(run)
  const result = runResult(run)
  const leavingForAsk = useRef(false)
  const mouth = useMouthPlayback()
  const latest = useRef({ run, last, summaries, best, outcome })
  latest.current = { run, last, summaries, best, outcome }

  useEffect(() => clearChapterSnapshot(chapter.key), [chapter.key])

  const saveForAsk = useCallback(() => {
    leavingForAsk.current = true
    playing.current?.stop()
    saveChapterSnapshot(chapter.key, latest.current)
  }, [chapter.key])
  const askTarget = useMemo(
    () => ({
      text: chapter.text,
      type: chapter.type,
      ipa: chapter.ipa,
      meaning: chapter.meaning,
      examples: chapter.examples,
    }),
    [chapter],
  )
  const getAttempts = useCallback(() => latest.current.summaries, [])
  const ask = useChapterAsk(askTarget, getAttempts, saveForAsk)

  useEffect(() => {
    const result = runResult(run)
    if (!result || outcome) return
    void record(result)
      .then((o) => {
        setOutcome(o)
        setBest(o.progress)
      })
      .catch((e: unknown) => console.error('[game] record failed', e))
  }, [passed]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!nextTexts) return
    let live = true
    const timer = setTimeout(() => {
      void nextTexts().then((texts) => {
        if (live && texts) void prefetchSpeech(texts, window.engclaw.tts, () => live)
      })
    }, 3000)
    return () => {
      live = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per target
  }, [chapter.key])

  const blocker = useBlocker(() => !leavingForAsk.current && totalAttempts(run) > 0 && !passed)

  useEffect(() => {
    if (phase !== 'recording') return
    const id = setInterval(() => setLevel(Math.min(1, levelRef.current * 8)), 80)
    return () => clearInterval(id)
  }, [phase])

  useEffect(
    () => () => {
      playing.current?.stop()
      void recorder.current?.stop().catch(() => undefined)
      if (requestId.current) void window.engclaw.inference.cancel({ requestId: requestId.current })
    },
    [],
  )

  const analyze = useCallback(
    async (samples: Float32Array) => {
      const id = crypto.randomUUID()
      requestId.current = id
      pending.current = samples
      setPhase('analyzing')
      setFailed(false)
      try {
        const res = await window.engclaw.inference.analyze({
          requestId: id,
          audio: samples,
          text: chapter.text,
        })
        if (requestId.current !== id) return
        requestId.current = null
        setPhase('idle')
        if (res.ok) {
          pending.current = null
          const attempt = evaluateAttempt(res.value)
          setLast({ attempt, result: res.value, samples })
          setSummaries((s) => [...s, summarizeAttempt(attempt, res.value)])
          setRun((r) => addAttempt(r, attempt))
          void saveToHistory(chapter.text, res.value, samples, setId)
        } else if (res.code === 'MODEL_MISSING') setDownloadOpen(true)
        else if (res.code !== 'CANCELLED') setFailed(true)
      } catch {
        if (requestId.current !== id) return
        requestId.current = null
        setPhase('idle')
        setFailed(true)
      }
    },
    [chapter.text, setId],
  )

  const stop = useCallback(async () => {
    const rec = recorder.current
    if (!rec) return
    recorder.current = null
    const take = await rec.stop()
    void analyze(take.samples)
  }, [analyze])

  const start = async (): Promise<void> => {
    playing.current?.stop()
    setMic(null)
    setFailed(false)
    setSeconds(0)
    levelRef.current = 0
    const { silenceAutoStop } = await window.engclaw.app.getSettings()
    const rec = new MicRecorder({
      silenceAutoStop,
      onTick: setSeconds,
      onLevel: (rms) => (levelRef.current = rms),
      onAutoStop: () => void stop(),
    })
    // One microphone at a time: a second press while it is still opening does nothing.
    if (recorder.current) return
    recorder.current = rec
    setStarting(true)
    try {
      await rec.start()
      if (recorder.current !== rec) return
      setStarting(false)
      setPhase('recording')
    } catch (err) {
      if (recorder.current !== rec) return
      recorder.current = null
      setStarting(false)
      const reason = classifyMicError(err)
      setMic({ reason, message: t(micGuidance(reason, platformOf(window.navigator.platform))) })
    }
  }

  const togglePlay = (): void => {
    if (playing.current) return playing.current.stop()
    if (!last) return
    const h = playPcm(last.samples, 16000)
    playing.current = h
    void h.done.finally(() => {
      playing.current = null
    })
  }

  const replay = (): void => {
    playing.current?.stop()
    setRun(newRun())
    setOutcome(null)
    setLast(null)
    setFailed(false)
  }

  return (
    <section className="flex h-full flex-col" data-testid="game-chapter">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b px-6 py-3">
        <h2 className="min-w-0 flex-1 text-lg font-semibold">{title}</h2>
        {best && (
          <span
            className="text-muted-foreground flex items-center gap-1.5 text-sm"
            data-testid="game-best"
          >
            {t('screens.game.best')}
            <StarRating stars={best.stars} size="sm" />
            <span className="tabular-nums">{Math.round(best.avgScore)}</span>
          </span>
        )}
        <AttemptTracker correct={correct} active={!passed} />
        <span className="text-sm tabular-nums" aria-hidden="true" data-testid="game-count">
          {correct}/{REQUIRED_CORRECT}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('screens.game.leave')}
          onClick={() => void navigate(leaveTo)}
        >
          <X />
        </Button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row lg:overflow-hidden">
        <div className="space-y-4 p-6 lg:flex-1 lg:overflow-auto">
          <div className="bg-card space-y-3 rounded-xl border border-input p-5">
            <p
              className="text-4xl leading-snug font-semibold wrap-break-word"
              data-testid="game-target"
            >
              <ClickableText text={chapter.text} />
            </p>
            <p className="text-muted-foreground text-lg" lang="en-fonipa">
              /{chapter.ipa}/
            </p>
            <p className="text-sm">
              <span className="text-muted-foreground">{t('screens.game.meaning')}: </span>
              {chapter.meaning}
            </p>
            {chapter.type !== 'word' && (
              <p className="text-muted-foreground text-xs">{t('screens.game.tapWord')}</p>
            )}
            <TargetAudioActions
              text={chapter.text}
              silenced={phase === 'recording'}
              extra={
                addCard && (
                  <AddCardButton
                    size="sm"
                    draft={{
                      text: chapter.text,
                      kind: chapter.type,
                      language: 'en',
                      meaning: chapter.meaning,
                      ipa: chapter.ipa,
                      examples: chapter.examples
                        .slice(0, 3)
                        .map((text) => ({ text, translation: null, source: 'dictionary' })),
                    }}
                  />
                )
              }
              onPlaybackStart={mouth.onPlaybackStart}
              onPlaybackStop={mouth.onPlaybackStop}
              ask={
                <ChapterAsk
                  {...ask}
                  text={chapter.text}
                  hasAttempts={summaries.length > 0}
                  busy={phase !== 'idle'}
                />
              }
            />
            <MouthPanel
              key={chapter.key}
              text={chapter.text}
              playback={mouth.playback}
              disabled={phase === 'recording'}
            />
          </div>
          <div className="bg-card rounded-xl border border-input p-5">
            <ExamplesPanel examples={chapter.examples} silenced={phase === 'recording'} />
          </div>

          {!passed && (
            <>
              {mic && (
                <Alert
                  className="border-destructive bg-destructive-soft text-destructive-soft-foreground flex flex-wrap items-center gap-3"
                  data-testid="game-error"
                >
                  <MicOff aria-hidden="true" className="size-4 shrink-0" />
                  <span className="flex-1">{mic.message}</span>
                  <Button size="sm" onClick={() => void start()}>
                    {t('practice.retry')}
                  </Button>
                </Alert>
              )}
              {failed && (
                <Alert
                  className="border-warning bg-warning-soft text-warning-soft-foreground flex items-center gap-3"
                  data-testid="game-error"
                >
                  <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                  <span className="flex-1">{t('screens.game.analysisFailed')}</span>
                  <Button
                    size="sm"
                    onClick={() =>
                      pending.current ? void analyze(pending.current) : setFailed(false)
                    }
                  >
                    {t('practice.retry')}
                  </Button>
                </Alert>
              )}
              <div className="flex justify-center">
                <RecordButton
                  recording={phase === 'recording'}
                  starting={starting}
                  level={level}
                  timer={formatTimer(seconds)}
                  disabled={!!mic || phase === 'analyzing'}
                  startTestId="game-record"
                  stopTestId="game-stop"
                  onStart={() => void start()}
                  onStop={() => void stop()}
                />
              </div>
              {phase === 'analyzing' && (
                <p
                  role="status"
                  className="text-muted-foreground text-sm"
                  data-testid="game-analyzing"
                >
                  {t('screens.game.analyzing')}
                </p>
              )}

              {last && phase === 'idle' && !mic && (
                <p className="text-muted-foreground text-sm">
                  {t('screens.game.sayIt', { count: REQUIRED_CORRECT - correct })}
                </p>
              )}

              {totalAttempts(run) > 0 && (
                <ol
                  aria-label={t('screens.game.attemptLog')}
                  className="flex flex-wrap gap-2 text-sm tabular-nums"
                  data-testid="game-log"
                >
                  {run.attempts.map((a, i) => (
                    <li
                      key={i}
                      className="bg-card flex items-center gap-1 rounded-full border px-2.5 py-0.5"
                    >
                      {Math.round(a.score)}
                      {a.correct ? (
                        <span aria-label={t('result.chipOk')}>✓</span>
                      ) : (
                        <span aria-label={t('screens.practice.needsWork')}>✗</span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
        </div>
        <ResultSidebar
          label={t('screens.game.result')}
          testId="game-sidebar"
          className="border-t lg:w-112 lg:shrink-0 lg:border-t-0"
        >
          <ResultSidebarBody>
            <div className="space-y-4 pt-4">
              {passed &&
                result &&
                renderResult({
                  run: result,
                  previous: outcome ? outcome.previous : best,
                  newBest: outcome ? outcome.improved : isNewBest(best, result),
                  onReplay: replay,
                })}
              {!last && !passed && phase === 'idle' && !mic && (
                <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
                  {t('screens.game.sayIt', { count: REQUIRED_CORRECT - correct })}
                </p>
              )}
              {last && phase !== 'analyzing' && (
                <div className="space-y-4" data-testid="game-feedback">
                  <div className="flex flex-wrap items-center gap-3">
                    <AttemptFeedbackChip
                      correct={last.attempt.correct}
                      text={t(
                        last.attempt.correct ? 'screens.game.correct' : 'screens.game.tryAgain',
                      )}
                    />
                    <span className="text-sm tabular-nums" data-testid="game-last-score">
                      {t('screens.game.lastAttempt', { score: Math.round(last.attempt.score) })}
                    </span>
                  </div>
                  <PronunciationResultSections
                    result={last.result}
                    text={chapter.text}
                    onPlay={togglePlay}
                    onRetry={() => void start()}
                    testId="game-details"
                  />
                </div>
              )}
            </div>
          </ResultSidebarBody>
        </ResultSidebar>
      </div>

      <AlertDialog open={blocker.state === 'blocked'}>
        <AlertDialogContent data-testid="game-leave-dialog" className="w-120">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('screens.game.leaveTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('screens.game.leaveBody', { n: correct })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              variant="outline"
              data-testid="game-leave-confirm"
              onClick={() => blocker.state === 'blocked' && blocker.proceed()}
            >
              {t('screens.game.leave')}
            </AlertDialogAction>
            <AlertDialogCancel
              variant="default"
              data-testid="game-leave-stay"
              onClick={() => blocker.state === 'blocked' && blocker.reset()}
            >
              {t('screens.game.stay')}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ModelDownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        onReady={() => {
          setDownloadOpen(false)
          if (pending.current) void analyze(pending.current)
        }}
      />
    </section>
  )
}
