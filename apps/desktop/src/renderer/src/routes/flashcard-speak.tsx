import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, MicOff, RotateCcw, X } from 'lucide-react'
import type { DeckCard, DeckSet } from '@engclaw/ipc-contract'
import { englishIpa } from '@/components/flashcards/card-dialog'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { speakListPath } from '@/components/flashcards/set-speak'
import {
  runSummary,
  speakRun,
  splitSpeakable,
  startRun,
  type SpeakAction,
  type SpeakRun,
} from '@/components/flashcards/speak-run'
import { useSetName } from '@/components/flashcards/use-set-name'
import { ExamplesPanel, TargetAudioActions } from '@/components/game-learning-aids'
import { HearReference } from '@/components/hear-reference'
import { ModelDownloadDialog } from '@/components/model-download-dialog'
import { MouthPanel } from '@/components/mouth-panel'
import { RecordButton } from '@/components/record-button'
import {
  PronunciationResultSections,
  ResultSidebar,
  ResultSidebarBody,
} from '@/components/result-sidebar'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ClickableText } from '@/components/ui/clickable-text'
import { AttemptFeedbackChip, StatTile } from '@/components/ui/game'
import { formatIpa } from '@/lib/dictionary'
import { LookupLanguage } from '@/lib/learning-language'
import { formatTimer } from '@/lib/practice'
import { notifyStarMoment } from '@/lib/star-prompt'
import { useMouthPlayback } from '@/lib/use-mouth-playback'
import { useTake, type Take } from '@/lib/use-take'
import { cn } from '@/lib/utils'
import { checkWord, type CheckLanguage } from '@/lib/word-check'

const toId = (raw: string | null): number | null => {
  const n = Number(raw)
  return raw !== null && Number.isInteger(n) && n > 0 ? n : null
}

/** Keeps each analysed attempt in the practice history; a storage failure never blocks the run. */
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

interface Attempt {
  take: Take
  passed: boolean
}

/**
 * Speaking practice over a flashcard set (ENGC-277), laid out like a game chapter: the card and
 * the record button on the left, the full result of the last attempt on the right, one card after
 * another, and a summary with the cards to practise again. `?set=` picks the set (all cards
 * without it) and `?card=` the card to start at.
 */
export function FlashcardSpeakPage() {
  const [params] = useSearchParams()
  const setId = toId(params.get('set'))
  const startAt = toId(params.get('card'))
  const { t } = useTranslation()
  const api = useDeckApi()
  const setName = useSetName()
  const [data, setData] = useState<{ set: DeckSet | null; cards: DeckCard[] } | 'failed' | null>(
    null,
  )
  const [run, setRun] = useState<SpeakRun>(() => startRun([]))
  // Every attempt per card in this run, so going back shows the card's last result again.
  const [attempts, setAttempts] = useState<Record<number, Attempt[]>>({})

  useEffect(() => {
    let live = true
    setData(null)
    Promise.all([api.sets(), api.cards(setId === null ? undefined : { setId })]).then(
      ([sets, cards]) => {
        if (!live) return
        setData({ set: sets.find((s) => s.id === setId) ?? null, cards })
        setRun(
          startRun(
            splitSpeakable(cards).cards.map((c) => c.id),
            startAt ?? undefined,
          ),
        )
        setAttempts({})
      },
      () => live && setData('failed'),
    )
    return () => {
      live = false
    }
  }, [api, setId, startAt])

  const send = useCallback((action: SpeakAction) => setRun((r) => speakRun(r, action)), [])
  const back = speakListPath(setId)

  if (data === null)
    return (
      <p role="status" className="p-6">
        {t('dict.loading')}
      </p>
    )
  const { cards } = data === 'failed' ? { cards: [] } : splitSpeakable(data.cards)
  if (data === 'failed' || cards.length === 0)
    return (
      <section className="mx-auto max-w-2xl space-y-3 p-6" data-testid="speak-unavailable">
        <p>{data === 'failed' ? t('dict.deck.failed') : t('dict.deck.speak.unavailable')}</p>
        <Button asChild variant="outline">
          <Link to={back}>{t('dict.deck.speak.back')}</Link>
        </Button>
      </section>
    )

  const byId = new Map(cards.map((c) => [c.id, c]))
  const name = data.set ? setName(data.set) : t('dict.deck.sets.allCards')
  const card = run.done ? null : (byId.get(run.ids[run.index]!) ?? null)

  return (
    <section className="flex h-full flex-col" data-testid="speak-screen">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b px-6 py-3">
        <h2 className="min-w-0 flex-1 text-lg font-semibold" data-testid="speak-title">
          {run.done
            ? t('dict.deck.speak.summaryTitle', { set: name })
            : t('dict.deck.speak.title', { set: name, n: run.index + 1, total: run.ids.length })}
        </h2>
        <RunDots run={run} onPick={(index) => send({ type: 'goto', index })} />
        <Button variant="ghost" size="icon" aria-label={t('dict.deck.speak.leave')} asChild>
          <Link to={back} data-testid="speak-leave">
            <X />
          </Link>
        </Button>
      </header>
      {card ? (
        <SpeakCard
          key={`${run.ids.join(',')}:${card.id}`}
          card={card}
          attempts={attempts[card.id] ?? []}
          first={run.index === 0}
          last={run.index === run.ids.length - 1}
          onAttempt={(attempt) => {
            setAttempts((all) => ({ ...all, [card.id]: [...(all[card.id] ?? []), attempt] }))
            send({
              type: 'result',
              id: card.id,
              passed: attempt.passed,
              score: attempt.take.result.score,
            })
          }}
          onPrevious={() => send({ type: 'previous' })}
          onNext={() => send({ type: 'next' })}
        />
      ) : (
        <RunSummary
          run={run}
          cards={byId}
          back={back}
          onAgain={(ids) => {
            setAttempts({})
            send({ type: 'restart', ids })
          }}
          allIds={cards.map((c) => c.id)}
        />
      )}
    </section>
  )
}

/** One dot per card of the run: clear, needs practice or not yet said; a dot opens its card. */
function RunDots({ run, onPick }: { run: SpeakRun; onPick: (index: number) => void }) {
  const { t } = useTranslation()
  if (run.ids.length > 30)
    return (
      <span className="text-sm tabular-nums" data-testid="speak-count">
        {runSummary(run).practised}/{run.ids.length}
      </span>
    )
  return (
    <ol
      aria-label={t('dict.deck.speak.cardsLabel')}
      className="flex flex-wrap items-center gap-1.5"
    >
      {run.ids.map((id, i) => {
        const result = run.results[id]
        const state = result ? (result.passed ? 'passed' : 'weak') : 'pending'
        const current = !run.done && i === run.index
        return (
          <li key={id}>
            <button
              type="button"
              data-testid="speak-dot"
              data-state={state}
              aria-current={current ? 'step' : undefined}
              aria-label={t(`dict.deck.speak.dot.${state}`, { n: i + 1 })}
              onClick={() => onPick(i)}
              className={cn(
                'focus-visible:ring-ring block size-4 rounded-full border-2 outline-none focus-visible:ring-2',
                state === 'passed' && 'border-success bg-success',
                state === 'weak' && 'border-warning bg-warning',
                state === 'pending' && 'border-input',
                current && 'ring-primary ring-2 ring-offset-2 ring-offset-background',
              )}
            />
          </li>
        )
      })}
    </ol>
  )
}

function SpeakCard({
  card,
  attempts,
  first,
  last,
  onAttempt,
  onPrevious,
  onNext,
}: {
  card: DeckCard
  attempts: Attempt[]
  first: boolean
  last: boolean
  onAttempt: (attempt: Attempt) => void
  onPrevious: () => void
  onNext: () => void
}) {
  const { t } = useTranslation()
  const language = card.language as CheckLanguage
  const english = language === 'en'
  const [ipa, setIpa] = useState<string | null>(card.ipa)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const mouth = useMouthPlayback()

  useEffect(() => {
    if (card.ipa || !english) return
    let live = true
    void englishIpa(card.text).then((made) => live && made && setIpa(made))
    return () => {
      live = false
    }
  }, [card.ipa, card.text, english])

  const take = useTake(
    card.text,
    (next) => {
      onAttempt({ take: next, passed: checkWord(card.text, language, next.result).passed })
      void saveToHistory(card.text, next)
    },
    () => setDownloadOpen(true),
    { language },
  )
  const recording = take.phase === 'recording'
  const analyzing = take.phase === 'analyzing'
  const busy = recording || analyzing || take.phase === 'starting'
  const latest = analyzing ? null : (attempts.at(-1) ?? null)

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row lg:overflow-hidden">
      <div className="space-y-4 p-6 lg:flex-1 lg:overflow-auto">
        <LookupLanguage language={language}>
          <div className="bg-card border-input space-y-3 rounded-xl border p-5">
            <p
              lang={card.language}
              className="text-4xl leading-snug font-semibold wrap-break-word"
              data-testid="speak-target"
            >
              {english ? <ClickableText text={card.text} /> : card.text}
            </p>
            {ipa && (
              <p className="text-muted-foreground text-lg" lang={`${card.language}-fonipa`}>
                {formatIpa(ipa)}
              </p>
            )}
            {card.meaning && (
              <p className="text-sm">
                <span className="text-muted-foreground">{t('screens.game.meaning')}: </span>
                {card.meaning}
              </p>
            )}
            {english ? (
              <>
                <TargetAudioActions
                  text={card.text}
                  silenced={recording}
                  onPlaybackStart={(clip) => {
                    take.silence()
                    mouth.onPlaybackStart(clip)
                  }}
                  onPlaybackStop={mouth.onPlaybackStop}
                />
                <MouthPanel text={card.text} playback={mouth.playback} disabled={recording} />
              </>
            ) : (
              <HearReference text={card.text} disabled={recording} />
            )}
          </div>
          {english && card.examples.length > 0 && (
            <div className="bg-card border-input rounded-xl border p-5">
              <ExamplesPanel examples={card.examples.map((e) => e.text)} silenced={recording} />
            </div>
          )}
        </LookupLanguage>

        {take.mic && (
          <Alert
            className="border-destructive bg-destructive-soft text-destructive-soft-foreground flex flex-wrap items-center gap-3"
            data-testid="speak-error"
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
            data-testid="speak-error"
          >
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            <span className="flex-1">{t('screens.game.analysisFailed')}</span>
            <Button size="sm" onClick={take.retry}>
              {t('practice.retry')}
            </Button>
          </Alert>
        )}
        <div className="flex justify-center">
          <RecordButton
            recording={recording}
            starting={take.phase === 'starting'}
            level={take.level}
            timer={formatTimer(take.seconds)}
            disabled={!!take.mic || analyzing || take.phase === 'starting'}
            startTestId="speak-record"
            stopTestId="speak-stop"
            onStart={() => void take.start()}
            onStop={() => void take.stop()}
          />
        </div>
        {analyzing && (
          <p
            role="status"
            className="text-muted-foreground text-center text-sm"
            data-testid="speak-analyzing"
          >
            {t('screens.game.analyzing')}
          </p>
        )}
        {attempts.length > 0 && (
          <ol
            aria-label={t('screens.game.attemptLog')}
            className="flex flex-wrap justify-center gap-2 text-sm tabular-nums"
            data-testid="speak-log"
          >
            {attempts.map((a, i) => (
              <li
                key={i}
                className="bg-card flex items-center gap-1 rounded-full border px-2.5 py-0.5"
              >
                {Math.round(a.take.result.score)}
                {a.passed ? (
                  <span aria-label={t('result.chipOk')}>✓</span>
                ) : (
                  <span aria-label={t('screens.practice.needsWork')}>✗</span>
                )}
              </li>
            ))}
          </ol>
        )}
        <div className="flex justify-between gap-2">
          <Button
            variant="outline"
            data-testid="speak-previous"
            disabled={busy || first}
            onClick={onPrevious}
          >
            <ChevronLeft className="rtl:rotate-180" />
            {t('dict.deck.speak.previous')}
          </Button>
          <Button
            variant={latest?.passed ? 'default' : 'outline'}
            data-testid="speak-next"
            disabled={busy}
            onClick={() => {
              take.silence()
              onNext()
            }}
          >
            {t(last ? 'dict.deck.speak.finish' : 'dict.deck.speak.next')}
            <ChevronRight className="rtl:rotate-180" />
          </Button>
        </div>
      </div>
      <ResultSidebar
        label={t('screens.game.result')}
        testId="speak-sidebar"
        className="border-t lg:w-112 lg:shrink-0 lg:border-t-0"
      >
        <ResultSidebarBody>
          {/* The result's own players speak the card's language, not the profile's. */}
          <LookupLanguage language={language}>
            <div className="space-y-4 pt-4">
              {latest ? (
                <div className="space-y-4" data-testid="speak-feedback">
                  <div className="flex flex-wrap items-center gap-3">
                    <AttemptFeedbackChip
                      correct={latest.passed}
                      text={t(latest.passed ? 'dict.deck.speak.clear' : 'dict.deck.speak.weak')}
                    />
                    <span className="text-sm tabular-nums" data-testid="speak-score">
                      {t('screens.game.lastAttempt', {
                        score: Math.round(latest.take.result.score),
                      })}
                    </span>
                  </div>
                  <PronunciationResultSections
                    result={latest.take.result}
                    text={card.text}
                    onPlay={() => take.replay(latest.take.samples)}
                    onRetry={() => void take.start()}
                    testId="speak-details"
                  />
                </div>
              ) : (
                !analyzing && (
                  <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
                    {t('dict.deck.speak.hint')}
                  </p>
                )
              )}
            </div>
          </LookupLanguage>
        </ResultSidebarBody>
      </ResultSidebar>
      <ModelDownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        onReady={() => {
          setDownloadOpen(false)
          take.retry()
        }}
      />
    </div>
  )
}

function RunSummary({
  run,
  cards,
  allIds,
  back,
  onAgain,
}: {
  run: SpeakRun
  cards: Map<number, DeckCard>
  allIds: number[]
  back: string
  onAgain: (ids: number[]) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { practised, weak, average } = runSummary(run)
  return (
    <div className="flex-1 overflow-auto p-6">
      <div
        className="bg-card mx-auto max-w-2xl space-y-5 rounded-xl border p-5"
        data-testid="speak-summary"
      >
        <h3 className="text-lg font-semibold" role="status">
          {t('dict.deck.speak.doneTitle')}
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <StatTile
            label={t('dict.deck.speak.practised')}
            value={`${practised}/${run.ids.length}`}
          />
          <StatTile
            label={t('screens.game.avgScore')}
            value={average === null ? '–' : String(Math.round(average))}
          />
        </div>
        <ol className="divide-y rounded-md border" data-testid="speak-summary-list">
          {run.ids.map((id, i) => {
            const card = cards.get(id)
            const result = run.results[id]
            if (!card) return null
            return (
              <li
                key={id}
                className="flex items-center gap-3 px-3 py-2"
                data-testid="speak-summary-card"
                data-state={result ? (result.passed ? 'passed' : 'weak') : 'pending'}
              >
                <span className="text-muted-foreground w-6 text-end text-xs tabular-nums">
                  {i + 1}
                </span>
                <span lang={card.language} className="min-w-0 flex-1 font-medium wrap-break-word">
                  {card.text}
                </span>
                {result ? (
                  <span className="flex items-center gap-1 text-sm tabular-nums">
                    {Math.round(result.score)}
                    {result.passed ? (
                      <Check
                        aria-label={t('dict.deck.speak.clear')}
                        className="text-success size-4"
                      />
                    ) : (
                      <X aria-label={t('dict.deck.speak.weak')} className="text-warning size-4" />
                    )}
                  </span>
                ) : (
                  <span className="text-muted-foreground text-xs">
                    {t('dict.deck.speak.notSaid')}
                  </span>
                )}
              </li>
            )
          })}
        </ol>
        {practised > 0 && weak.length === 0 && (
          <p className="text-muted-foreground text-sm" data-testid="speak-all-passed">
            {t('dict.deck.speak.allPassed')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {weak.length > 0 && (
            <Button data-testid="speak-again-weak" onClick={() => onAgain(weak)}>
              <RotateCcw />
              {t('dict.deck.speak.againWeak')}
            </Button>
          )}
          <Button
            variant={weak.length > 0 ? 'outline' : 'default'}
            data-testid="speak-again-all"
            onClick={() => onAgain(allIds)}
          >
            {t('dict.deck.speak.againAll')}
          </Button>
          <Button variant="ghost" data-testid="speak-back" onClick={() => void navigate(back)}>
            {t('dict.deck.speak.back')}
          </Button>
        </div>
      </div>
    </div>
  )
}
