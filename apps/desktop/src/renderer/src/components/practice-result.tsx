import { HearReference } from '@/components/hear-reference'
import { useEffect, useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { BookOpen, Check, Mic, Play, RotateCcw, Square, Volume2, X } from 'lucide-react'
import type { PronunciationResult } from '@engclaw/ipc-contract'
import { WordPractice, type WordPracticeControls } from '@/components/shadowing/word-practice'
import { Chart } from '@/components/detail-charts'
import { ArticulationView } from '@/components/articulation-view'
import { SoundButtons } from '@/components/sound-buttons'
import { ipaPhones } from '@/lib/articulation'
import { useWordArticulation } from '@/lib/use-word-articulation'
import { Button } from '@/components/ui/button'
import { useWordLookup } from '@/lib/word-lookup'
import { normalizeWord } from '@/lib/words'
import { ClickableText } from '@/components/ui/clickable-text'
import { ClickableWord } from '@/components/ui/clickable-word'
import { ScoreRing } from '@/components/ui/score-ring'
import { playChime } from '@/lib/audio'
import { detailSeries } from '@/lib/charts'
import {
  heardSounds,
  heardText,
  isWrongPhone,
  recognizeWords,
  type WordRecognition,
  subScores,
  verdictOf,
  wordChips,
  type WordChip,
} from '@/lib/result'
import { cn } from '@/lib/utils'

/** The result's view model, derived once and shared by the summary and the detail tabs. */
export function useResultView(result: PronunciationResult, text: string) {
  return useMemo(() => {
    const chips = wordChips(result, text)
    return {
      text,
      chips,
      verdict: verdictOf(chips),
      scores: subScores(result),
      recognition: recognizeWords(
        chips.map((chip) => chip.word),
        result.transcribe,
      ),
    }
  }, [result, text])
}
export type ResultView = ReturnType<typeof useResultView>

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-card min-w-0 rounded-lg border px-3 py-2" data-testid="result-tile">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  )
}

/** Score ring, sub-scores, words with ✓/✗ marks (never colour alone), feedback and actions. */
export function ResultSummary({
  result,
  view,
  selected,
  saved,
  onSelect,
  onTryAgain,
  onReplay,
  onSpeakFreely,
  onStartOver,
  clarity = false,
  technicalDetails,
}: {
  result: PronunciationResult
  view: ResultView
  selected: number | null
  saved: boolean
  onSelect: (position: number) => void
  onTryAgain: () => void
  onReplay: () => void
  /** Read-aloud tab: one click to the free-speaking tab. */
  onSpeakFreely?: () => void
  /** Free tab: forget this take and text. */
  onStartOver?: () => void
  clarity?: boolean
  technicalDetails?: ReactNode
}) {
  const { t } = useTranslation()
  useEffect(() => playChime(), [result])
  const { chips, verdict, scores } = view
  const scoreBlock = (
    <div className="flex flex-wrap items-center gap-4">
      <ScoreRing score={result.score} />
      <div className="grid min-w-0 grid-cols-3 gap-2">
        <Tile label={t('screens.practice.accuracy')} value={scores.accuracy} />
        <Tile label={t('screens.practice.words')} value={scores.words} />
        {scores.pace !== null && <Tile label={t('screens.practice.pace')} value={scores.pace} />}
      </div>
    </div>
  )
  return (
    <div className="bg-card space-y-5 rounded-xl border border-input p-5" data-testid="result-card">
      {clarity ? (
        <div className="space-y-1">
          <p className="font-semibold" data-testid="result-clarity">
            {t('result.recognizedCount', {
              recognized: view.recognition.filter((word) => word.matched).length,
              total: chips.length,
            })}
          </p>
          <p className="text-muted-foreground text-sm">
            {t('result.heardSentence', { text: heardText(result) || '…' })}
          </p>
        </div>
      ) : (
        <>
          {scoreBlock}
          <p className="text-muted-foreground text-sm" data-testid="result-verdict">
            {verdict.flagged === 0
              ? t('result.verdictAll', { total: verdict.total })
              : t('result.verdict', { flagged: verdict.flagged, total: verdict.total })}
          </p>
        </>
      )}
      <p className="text-2xl leading-loose" data-testid="result-chips">
        {chips.map((c) => {
          const heard = view.recognition[c.position]
          const flagged = clarity ? !heard?.matched : !!c.error
          const label = clarity
            ? t(heard?.matched ? 'result.recognizedWord' : 'result.unrecognizedWord')
            : c.error
              ? t('result.chipTip', {
                  confidence: Math.round(c.error.confidence * 100),
                  expected: c.error.expected,
                  actual: c.error.actual || '∅',
                })
              : t('result.chipOk')
          return (
            <span key={c.position} className="me-2 inline-block">
              <ClickableWord
                data-testid="word-chip"
                data-flagged={flagged}
                aria-expanded={c.position === selected}
                title={label}
                onClick={() => onSelect(c.position)}
                className={cn(
                  flagged
                    ? 'bg-destructive-soft text-destructive-soft-foreground decoration-destructive'
                    : 'text-success-soft-foreground',
                )}
              >
                {c.word}
              </ClickableWord>
              {flagged ? (
                <X
                  className="text-destructive ms-0.5 inline size-4"
                  aria-label={clarity ? label : t('screens.practice.needsWork')}
                />
              ) : (
                <Check className="text-success ms-0.5 inline size-4" aria-label={label} />
              )}
            </span>
          )
        })}
      </p>
      {!clarity && (
        <p className="bg-info-soft text-info-soft-foreground rounded-md p-3 text-sm">
          {t(`pronounce.feedback.${result.feedback.code}`, {
            words: result.feedback.words.join(', '),
          })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" data-testid="result-try-again" onClick={onTryAgain}>
          <RotateCcw />
          {t('practice.retry')}
        </Button>
        <Button size="sm" variant="outline" data-testid="result-replay" onClick={onReplay}>
          <Play />
          {t('screens.practice.playTake')}
        </Button>
        {onStartOver && (
          <Button size="sm" variant="ghost" data-testid="result-start-over" onClick={onStartOver}>
            {t('screens.practice.startOver')}
          </Button>
        )}
        {onSpeakFreely && (
          <Button
            size="sm"
            variant="outline"
            data-testid="result-speak-freely"
            onClick={onSpeakFreely}
          >
            <Mic />
            {t('screens.practice.speakFreely')}
          </Button>
        )}
      </div>
      {clarity && (
        <details className="rounded-md border p-3" data-testid="result-technical">
          <summary className="cursor-pointer text-sm font-medium">
            {t('result.technicalDetails')}
          </summary>
          <div className="mt-3 space-y-4">
            {scoreBlock}
            {technicalDetails}
          </div>
        </details>
      )}
      {saved && (
        <p
          role="status"
          className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm"
          data-testid="result-saved"
        >
          {t('screens.practice.savedNote')}
          <Link to="/history" className="text-primary underline underline-offset-4">
            {t('screens.practice.viewHistory')}
          </Link>
        </p>
      )}
    </div>
  )
}

export interface WordPlayback {
  play: (position: number) => void
  stop: () => void
  position: number | null
  spans: PronunciationResult['word_audio_spans']
  practice?: WordPracticeControls
}

function WordDetail({
  chip,
  text,
  wordPlayback,
  recognition,
}: {
  chip: WordChip
  text: string
  wordPlayback?: WordPlayback
  recognition?: WordRecognition
}) {
  const { t } = useTranslation()
  const e = chip.error
  const lookup = useWordLookup()
  const sounds = useMemo(
    () =>
      e?.phones.length
        ? e.phones.map((p) => p.expected)
        : chip.expected.length
          ? chip.expected
          : ipaPhones(e?.expected ?? ''),
    [chip, e],
  )
  const unclearPhone = e?.phones.find(
    (phone) => phone.expected && phone.expected !== phone.heard && isWrongPhone(phone.confidence),
  )
  const art = useWordArticulation(chip.word, sounds)
  const playingWord = wordPlayback?.position === chip.position
  const recordedWord = wordPlayback?.spans?.[chip.position]
  const soundDetails = (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{t('result.expected')}</dt>
        <dd className="font-mono" data-testid="word-expected" lang="en-fonipa">
          <SoundButtons
            sounds={sounds}
            selected={art.selected}
            onPick={art.pick}
            wrong={(i) => isWrongPhone(e?.phones[i]?.confidence ?? 0)}
          />
        </dd>
        {e && (
          <>
            <dt className="text-muted-foreground">{t('result.heard')}</dt>
            <dd className="font-mono" data-testid="word-heard">
              {e.phones.length
                ? e.phones.map((p, i) => (
                    <span
                      key={i}
                      className={cn(
                        isWrongPhone(p.confidence) && 'decoration-score-low underline decoration-2',
                      )}
                    >
                      {p.heard || '∅'}
                    </span>
                  ))
                : e.actual || '∅'}
            </dd>
          </>
        )}
      </dl>
      {e?.actual_word && (
        <p className="text-muted-foreground text-sm" data-testid="word-actual">
          {t('result.understood', { word: e.actual_word })}
        </p>
      )}
      {sounds.length > 0 && <ArticulationView {...art.view} />}
    </>
  )
  return (
    <div className="space-y-2 rounded-md border p-3" data-testid="word-detail">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-semibold">{chip.word}</span>
        <Button
          variant="outline"
          size="sm"
          data-testid="word-hear"
          disabled={art.loading || wordPlayback?.practice?.recording}
          onClick={() => {
            wordPlayback?.stop()
            void art.hear()
          }}
        >
          <Volume2 />
          {art.loading ? t('reference.loading') : t('result.hearIt')}
        </Button>
        {wordPlayback && recordedWord && (
          <Button
            variant="outline"
            size="sm"
            data-testid="word-replay-recording"
            disabled={wordPlayback.practice?.recording}
            onClick={() => {
              art.stopAudio()
              wordPlayback.play(chip.position)
            }}
          >
            {playingWord ? <Square /> : <Play />}
            {t(playingWord ? 'result.stopWordRecording' : 'result.playWordRecording')}
          </Button>
        )}
        {lookup && (
          <Button
            variant="outline"
            size="sm"
            data-testid="word-lookup"
            onClick={() => lookup(normalizeWord(chip.word), text)}
          >
            <BookOpen />
            {t('dict.lookup')}
          </Button>
        )}
      </div>
      {wordPlayback && !recordedWord && (
        <p className="text-muted-foreground text-xs">{t('result.wordRecordingUnavailable')}</p>
      )}
      {recognition ? (
        <>
          <p className="text-sm font-medium" data-testid="word-recognition">
            {t(recognition.matched ? 'result.recognizedWord' : 'result.unrecognizedWord')}
          </p>
          {!recognition.matched && recognition.heard && (
            <p className="text-sm">{t('result.understood', { word: recognition.heard })}</p>
          )}
          {unclearPhone && (
            <p className="text-sm" data-testid="word-unclear-sound">
              {t('result.unclearSound', { sound: unclearPhone.expected })}
            </p>
          )}
          <details className="rounded-md border p-2">
            <summary className="cursor-pointer text-sm">{t('result.soundDetails')}</summary>
            <div className="mt-2 space-y-2">{soundDetails}</div>
          </details>
        </>
      ) : (
        soundDetails
      )}
      {wordPlayback?.practice && (
        <WordPractice
          key={chip.position}
          word={chip.word}
          controls={wordPlayback.practice}
          onPrepare={() => {
            art.stopAudio()
            wordPlayback.stop()
          }}
        />
      )}
    </div>
  )
}

/** Phonemes tab: the sentence's sounds with the wrong ones underlined, what we heard, the trace. */
export function PhonemesDetail({
  result,
  view,
  onReplay,
  replaying = false,
  recording = false,
}: {
  result: PronunciationResult
  view: ResultView
  onReplay: () => void
  replaying?: boolean
  recording?: boolean
}) {
  const { t } = useTranslation()
  const series = useMemo(() => detailSeries(result), [result])
  const sounds = useMemo(() => heardSounds(result), [result])
  const heard = heardText(result)
  const { expected_phones } = result.differences
  return (
    <div className="space-y-4" data-testid="result-phonemes">
      <div className="flex flex-wrap gap-2">
        <HearReference
          text={view.text}
          disabled={replaying || recording}
          testId="phonemes-reference"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={recording}
          aria-pressed={replaying}
          data-testid="phonemes-replay"
          onClick={onReplay}
        >
          {replaying ? <Square /> : <Play />}
          {t('screens.practice.playTake')}
        </Button>
      </div>
      <section>
        <h4 className="text-muted-foreground text-xs font-medium uppercase">
          {t('result.expected')}
        </h4>
        <p className="font-mono text-xl" lang="en-fonipa" data-testid="result-expected-sounds">
          {view.chips.map((c) => (
            <span key={c.position} className="me-3 inline-block">
              {c.error?.phones.length
                ? c.error.phones.map((p, i) => (
                    <span
                      key={i}
                      className={cn(
                        isWrongPhone(p.confidence) &&
                          'decoration-score-low underline decoration-2 underline-offset-4',
                      )}
                    >
                      {p.expected}
                    </span>
                  ))
                : (expected_phones[c.position] ?? []).join('')}
            </span>
          ))}
        </p>
      </section>
      {heard && (
        <section>
          <h4 className="text-muted-foreground text-xs font-medium uppercase">
            {t('result.weHeard')}
          </h4>
          <p data-testid="result-heard-text">
            <ClickableText text={heard} />
          </p>
        </section>
      )}
      {sounds.length > 0 && (
        <section>
          <h4 className="text-muted-foreground text-xs font-medium uppercase">
            {t('result.yourSounds')}
          </h4>
          <p className="font-mono" data-testid="result-sounds">
            {sounds.map((s, i) => (
              <span
                key={i}
                data-confident={s.confident}
                className={s.confident ? '' : 'opacity-40'}
              >
                {s.phone}{' '}
              </span>
            ))}
          </p>
        </section>
      )}
      <Chart
        testId="chart-phoneme"
        title={t('result.chartPhoneme')}
        lines={[
          {
            label: t('result.chartReference'),
            values: series.phoneme.reference,
            className: 'stroke-muted-foreground',
          },
          { label: t('result.chartYou'), values: series.phoneme.you, className: 'stroke-primary' },
        ]}
      />
    </div>
  )
}

/** Pitch tab: F0 and energy, or the "No pitch to show" advice when nothing could be tracked. */
export function PitchDetail({ result }: { result: PronunciationResult }) {
  const { t } = useTranslation()
  const series = useMemo(() => detailSeries(result), [result])
  if (series.f0.length < 2 || series.f0.every((v) => !v))
    return (
      <div
        className="bg-muted/40 space-y-1 rounded-md border border-dashed p-4 text-sm"
        data-testid="pitch-empty"
      >
        <p className="font-medium">{t('screens.practice.pitchEmptyTitle')}</p>
        <p className="text-muted-foreground">{t('screens.practice.pitchEmptyBody')}</p>
      </div>
    )
  return (
    <div className="space-y-4">
      <Chart
        testId="chart-f0"
        title={t('result.chartF0')}
        lines={[{ label: 'F0', values: series.f0, className: 'stroke-primary' }]}
      />
      <Chart
        testId="chart-energy"
        title={t('result.chartEnergy')}
        lines={[{ label: 'Energy', values: series.energy, className: 'stroke-primary' }]}
      />
    </div>
  )
}

/** Words tab: every word with its mark, and the sound-by-sound detail of the selected one. */
export function WordsDetail({
  view,
  selected,
  onSelect,
  wordPlayback,
  clarity = false,
}: {
  view: ResultView
  selected: number | null
  onSelect: (position: number) => void
  wordPlayback?: WordPlayback
  clarity?: boolean
}) {
  const { t } = useTranslation()
  const current = view.chips.find((c) => c.position === selected)
  return (
    <div className="space-y-3">
      {current ? (
        <WordDetail
          chip={current}
          text={view.text}
          wordPlayback={wordPlayback}
          recognition={clarity ? view.recognition[current.position] : undefined}
        />
      ) : (
        view.verdict.flagged > 0 && (
          <p className="text-muted-foreground text-sm">{t('screens.practice.pickWord')}</p>
        )
      )}
      <ul className="space-y-1 text-sm">
        {view.chips.map((c) => {
          const flagged = clarity ? !view.recognition[c.position]?.matched : !!c.error
          return (
            <li key={c.position}>
              <Button
                variant="ghost"
                type="button"
                aria-pressed={c.position === selected}
                onClick={() => onSelect(c.position)}
                className={cn(
                  'h-auto justify-start whitespace-normal font-normal focus-visible:ring-ring/50 flex w-full items-center justify-between rounded-md border px-3 py-1.5 text-start focus-visible:ring-[3px] focus-visible:outline-none',
                  c.position === selected && 'bg-primary-soft',
                )}
              >
                <span>{c.word}</span>
                <span
                  className={cn(
                    'flex items-center gap-1',
                    flagged ? 'text-destructive-soft-foreground' : 'text-success-soft-foreground',
                  )}
                >
                  {flagged ? <X className="size-4" /> : <Check className="size-4" />}
                  {clarity
                    ? t(flagged ? 'result.unrecognizedWord' : 'result.recognizedWord')
                    : t(flagged ? 'screens.practice.needsWork' : 'result.chipOk')}
                </span>
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
