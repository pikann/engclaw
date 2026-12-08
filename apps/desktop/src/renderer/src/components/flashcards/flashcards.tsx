import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, FileDown, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import type {
  DeckCard,
  DeckGrade,
  DeckSession,
  DeckSet,
  DeckSetImportPreview,
  DeckStats,
  DictionaryWord,
  LearningFileResult,
} from '@engclaw/ipc-contract'
import { AiSetDialog } from '@/components/flashcards/ai-set-dialog'
import { CardDialog } from '@/components/flashcards/card-dialog'
import { CardExamples } from '@/components/flashcards/card-examples'
import { useDeckApi } from '@/components/flashcards/deck-api'
import { CardList, DeleteSetDialog, SetDialog, SetList } from '@/components/flashcards/sets'
import { SetPlay } from '@/components/flashcards/set-play'
import { ImportSetDialog } from '@/components/flashcards/share-dialog'
import { SetSpeak } from '@/components/flashcards/set-speak'
import { useSetName } from '@/components/flashcards/use-set-name'
import { HearReference } from '@/components/hear-reference'
import { Pane, useLayout } from '@/components/screens/shell'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  GRADE_KEYS,
  heatLevel,
  nextQuestion,
  percent,
  pickAnswer,
  quizDone,
  startQuiz,
  type QuizState,
} from '@/lib/deck'
import { formatIpa, groupSenses } from '@/lib/dictionary'
import { cn } from '@/lib/utils'

const GRADES: DeckGrade[] = ['again', 'hard', 'good', 'easy']
const HEAT = ['bg-muted', 'bg-primary/25', 'bg-primary/50', 'bg-primary/75', 'bg-primary']

type Load<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error' }

function CardBack({ entry }: { entry: DictionaryWord }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3 text-start" data-testid="flashcard-back">
      {groupSenses(entry.senses).map((g) => (
        <div key={g.pos} className="space-y-1">
          <p className="text-muted-foreground text-xs font-medium">
            {t(`dict.pos.${g.pos}`, { defaultValue: g.pos })}
          </p>
          <ol className="list-decimal space-y-1 ps-5 text-sm">
            {g.senses.slice(0, 3).map((s, i) => (
              <li key={i}>
                {s.definition}
                {s.example && (
                  <span className="text-muted-foreground block italic">“{s.example}”</span>
                )}
              </li>
            ))}
          </ol>
        </div>
      ))}
      {entry.morphemes.length > 0 && (
        <div>
          <p className="text-muted-foreground mb-1 text-xs font-medium">{t('dict.deck.parts')}</p>
          <ul className="flex flex-wrap gap-2 text-sm">
            {entry.morphemes.map((m, i) => (
              <li key={`${i}-${m.form}`} className="rounded-md border px-2 py-1">
                <span className="font-semibold">{m.form}</span>
                <span className="text-muted-foreground"> · {m.root.meaning}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The back of a card that is not a dictionary word: its own meaning and note. */
export function CardNotes({ card }: { card: Pick<DeckCard, 'meaning' | 'note'> }) {
  return (
    <div className="space-y-3 text-start" data-testid="flashcard-back">
      {card.meaning && (
        <p className="text-center text-lg" data-testid="flashcard-meaning">
          {card.meaning}
        </p>
      )}
      {card.note && (
        <p className="text-muted-foreground text-sm" data-testid="flashcard-note">
          {card.note}
        </p>
      )}
    </div>
  )
}

function ReviewPane({
  setId,
  drillRootId,
  onDrillExit,
  onChanged,
}: {
  setId: number | null
  drillRootId: number | null
  onDrillExit: () => void
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const [session, setSession] = useState<Load<DeckSession>>({ status: 'loading' })
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (): Promise<void> => {
    try {
      const next = await api.next(
        drillRootId !== null ? { rootId: drillRootId } : setId !== null ? { setId } : undefined,
      )
      setSession({ status: 'ready', value: next })
      setRevealed(false)
    } catch {
      setSession({ status: 'error' })
    }
  }, [api, drillRootId, setId])

  useEffect(() => {
    setSession({ status: 'loading' })
    void load()
  }, [load])

  const grade = useCallback(
    async (g: DeckGrade): Promise<void> => {
      if (session.status !== 'ready' || !session.value || busy) return
      setBusy(true)
      try {
        await api.review({ id: session.value.card.id, grade: g })
        onChanged()
        await load()
      } catch {
        setSession({ status: 'error' })
      } finally {
        setBusy(false)
      }
    },
    [api, session, busy, load, onChanged],
  )

  const current = session.status === 'ready' ? session.value : null
  useEffect(() => {
    if (!current) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (e.key === ' ' && !revealed) {
        e.preventDefault()
        setRevealed(true)
      } else if (revealed && GRADE_KEYS[e.key]) void grade(GRADE_KEYS[e.key]!)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current, revealed, grade])

  return (
    <div className="space-y-4 p-4" data-testid="flashcards-review">
      {drillRootId !== null && (
        <div className="bg-primary-soft flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm">
          <span>{t('dict.deck.drilling')}</span>
          <Button size="xs" variant="outline" data-testid="drill-exit" onClick={onDrillExit}>
            {t('dict.deck.drillExit')}
          </Button>
        </div>
      )}
      {session.status === 'loading' && (
        <p role="status" className="text-muted-foreground text-sm">
          {t('dict.loading')}
        </p>
      )}
      {session.status === 'error' && (
        <p role="alert" className="text-destructive text-sm">
          {t('dict.deck.failed')}
        </p>
      )}
      {session.status === 'ready' && !session.value && (
        <div className="space-y-1 py-8 text-center" data-testid="flashcards-empty">
          <h3 className="text-lg font-semibold">{t('dict.deck.doneTitle')}</h3>
          <p className="text-muted-foreground text-sm">{t('dict.deck.doneBody')}</p>
        </div>
      )}
      {current && (
        <article
          aria-label={t('dict.deck.card')}
          className="space-y-4 rounded-xl border p-6"
          data-testid="flashcard"
        >
          <p className="text-muted-foreground text-xs" data-testid="flashcard-remaining">
            {t('dict.deck.dueCount', { count: current.remaining.due })} ·{' '}
            {t('dict.deck.newCount', { count: current.remaining.new })}
          </p>
          <div className="flex flex-col items-center gap-2 text-center">
            <h2
              lang={current.card.language}
              className="text-3xl font-semibold break-words"
              data-testid="flashcard-word"
            >
              {current.card.text}
            </h2>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {(
                current.entry?.pronunciations.slice(0, 1) ??
                (current.card.ipa ? [current.card.ipa] : [])
              ).map((ipa) => (
                <span key={ipa} lang={`${current.card.language}-fonipa`} aria-label={t('dict.ipa')}>
                  {formatIpa(ipa)}
                </span>
              ))}
              <HearReference text={current.card.text} variant="ghost" />
            </div>
          </div>
          {revealed ? (
            <>
              {current.entry ? (
                <CardBack entry={current.entry} />
              ) : (
                <CardNotes card={current.card} />
              )}
              <CardExamples
                card={current.card}
                onChange={(card) => setSession({ status: 'ready', value: { ...current, card } })}
              />
              <div
                role="group"
                aria-label={t('dict.deck.title')}
                className="grid grid-cols-4 gap-2"
                data-testid="grade-buttons"
              >
                {GRADES.map((g, i) => (
                  <Button
                    key={g}
                    variant={g === 'good' ? 'default' : 'outline'}
                    disabled={busy}
                    data-testid={`grade-${g}`}
                    onClick={() => void grade(g)}
                  >
                    {t(`dict.deck.grade.${g}`)}
                    <kbd className="text-muted-foreground ms-1 text-xs">{i + 1}</kbd>
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-1 text-center">
              <Button data-testid="flashcard-show" onClick={() => setRevealed(true)}>
                {t('dict.deck.show')}
              </Button>
              <p className="text-muted-foreground text-xs">{t('dict.deck.showHint')}</p>
            </div>
          )}
        </article>
      )}
    </div>
  )
}

function QuizPane({ setId, onAnswered }: { setId: number | null; onAnswered: () => void }) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const [state, setState] = useState<Load<QuizState>>({ status: 'loading' })

  const load = useCallback(async (): Promise<void> => {
    setState({ status: 'loading' })
    try {
      setState({
        status: 'ready',
        value: startQuiz(await api.quiz(setId === null ? undefined : { setId })),
      })
    } catch {
      setState({ status: 'error' })
    }
  }, [api, setId])
  useEffect(() => void load(), [load])

  if (state.status === 'loading')
    return (
      <p role="status" className="text-muted-foreground p-4 text-sm">
        {t('dict.loading')}
      </p>
    )
  if (state.status === 'error')
    return (
      <p role="alert" className="text-destructive p-4 text-sm">
        {t('dict.deck.failed')}
      </p>
    )
  const quiz = state.value
  if (quiz.questions.length === 0)
    return (
      <p className="text-muted-foreground p-4 text-sm" data-testid="quiz-empty">
        {t('dict.deck.quizUi.empty')}
      </p>
    )
  if (quizDone(quiz))
    return (
      <div className="space-y-3 p-4 text-center" data-testid="quiz-result">
        <p className="text-lg font-semibold">
          {t('dict.deck.quizUi.score', { score: quiz.score, total: quiz.questions.length })}
        </p>
        <Button onClick={() => void load()}>{t('dict.deck.quizUi.again')}</Button>
      </div>
    )

  const q = quiz.questions[quiz.index]!
  const answered = quiz.picked !== null
  const choose = (i: number): void => {
    if (answered) return
    setState({ status: 'ready', value: pickAnswer(quiz, i) })
    void api.quizAnswer({ id: q.cardId, correct: i === q.answer }).then(onAnswered, () => undefined)
  }
  const last = quiz.index === quiz.questions.length - 1

  return (
    <div className="space-y-4 p-4" data-testid="quiz">
      <p className="text-muted-foreground text-xs">
        {t('dict.deck.quizUi.progress', { n: quiz.index + 1, total: quiz.questions.length })} ·{' '}
        {t('dict.deck.quizUi.hint')}
      </p>
      <h2 className="text-xl font-semibold">
        {t('dict.deck.quizUi.prompt', { word: q.word })}
        {q.ipa && (
          <span lang="en-fonipa" className="text-muted-foreground ms-2 text-base font-normal">
            {formatIpa(q.ipa)}
          </span>
        )}
      </h2>
      <ul className="space-y-2" data-testid="quiz-options">
        {q.options.map((option, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={answered}
              aria-pressed={quiz.picked === i}
              data-testid="quiz-option"
              data-correct={answered ? String(i === q.answer) : undefined}
              onClick={() => choose(i)}
              className={cn(
                'focus-visible:ring-ring/50 w-full rounded-lg border px-3 py-2 text-start text-sm focus-visible:ring-[3px] focus-visible:outline-none',
                !answered && 'hover:bg-primary-soft',
                answered && i === q.answer && 'border-success bg-success-soft',
                answered && quiz.picked === i && i !== q.answer && 'border-destructive',
              )}
            >
              {option}
            </button>
          </li>
        ))}
      </ul>
      {answered && (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="text-sm">
            {quiz.picked === q.answer ? t('dict.deck.quizUi.correct') : t('dict.deck.quizUi.wrong')}
          </p>
          <Button
            data-testid="quiz-next"
            onClick={() => setState({ status: 'ready', value: nextQuestion(quiz) })}
          >
            {last ? t('dict.deck.quizUi.finish') : t('dict.deck.quizUi.next')}
          </Button>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, id }: { label: string; value: string | number; id: string }) {
  return (
    <div className="rounded-md border px-3 py-2">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums" data-testid={`stat-${id}`}>
        {value}
      </dd>
    </div>
  )
}

function StatsPane({
  stats,
  withFiles,
  onImported,
}: {
  stats: Load<DeckStats>
  /** Export and import cover the whole deck, so they only show for "All cards". */
  withFiles: boolean
  onImported: () => void
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const [notice, setNotice] = useState<string | null>(null)

  const report = (res: LearningFileResult): void => {
    if (res.status === 'exported') setNotice(t('dict.deck.file.exported', { count: res.count }))
    else if (res.status === 'imported') {
      setNotice(t('dict.deck.file.imported', res))
      onImported()
    } else if (res.status === 'error')
      setNotice(t('dict.deck.file.error', { message: res.message }))
  }

  if (stats.status !== 'ready')
    return (
      <p
        className="text-muted-foreground p-4 text-sm"
        role={stats.status === 'error' ? 'alert' : 'status'}
      >
        {stats.status === 'error' ? t('dict.deck.failed') : t('dict.loading')}
      </p>
    )
  const s = stats.value
  const max = Math.max(0, ...s.heatmap.map((d) => d.count))
  const none = t('dict.deck.stats.none')
  return (
    <div className="space-y-5 p-4" data-testid="deck-stats">
      <dl className="grid grid-cols-2 gap-2">
        <Stat id="total" label={t('dict.deck.stats.total')} value={s.total} />
        <Stat id="due" label={t('dict.deck.stats.dueToday')} value={s.dueToday} />
        <Stat id="new" label={t('dict.deck.stats.new')} value={s.newCards} />
        <Stat id="learning" label={t('dict.deck.stats.learning')} value={s.learning} />
        <Stat id="mature" label={t('dict.deck.stats.mature')} value={s.mature} />
        <Stat id="streak" label={t('dict.deck.stats.streak')} value={s.streak} />
        <Stat
          id="retention"
          label={t('dict.deck.stats.retention')}
          value={percent(s.retention) || none}
        />
        <Stat
          id="quiz"
          label={t('dict.deck.stats.quizAccuracy')}
          value={percent(s.quizAccuracy) || none}
        />
      </dl>

      <section aria-labelledby="deck-heatmap" className="space-y-1.5">
        <h4 id="deck-heatmap" className="text-xs font-medium">
          {t('dict.deck.stats.heatmap')}
        </h4>
        <ul className="grid grid-cols-10 gap-1" data-testid="deck-heatmap">
          {s.heatmap.map((d) => (
            <li
              key={d.day}
              title={t('dict.deck.stats.heatmapDay', { count: d.count })}
              data-count={d.count}
              className={cn('aspect-square rounded-sm', HEAT[heatLevel(d.count, max)])}
            />
          ))}
        </ul>
      </section>

      {s.roots.length > 0 && (
        <section aria-labelledby="deck-roots" className="space-y-2">
          <h4 id="deck-roots" className="text-xs font-medium">
            {t('dict.deck.stats.roots')}
          </h4>
          <ul className="space-y-2" data-testid="deck-root-mastery">
            {s.roots.slice(0, 12).map((r) => (
              <li key={r.rootId} className="space-y-1 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium break-words">{r.root}</span>
                  <span className="text-muted-foreground text-xs">
                    {t('dict.deck.stats.rootMastery', { mature: r.mature, total: r.total })}
                  </span>
                </div>
                <Progress
                  value={(r.mature / r.total) * 100}
                  aria-label={`${r.root}: ${r.meaning}`}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {withFiles && (
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              data-testid="deck-export"
              disabled={s.total === 0}
              onClick={async () => report(await api.export())}
            >
              <Download />
              {t('dict.deck.file.export')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              data-testid="deck-import"
              onClick={async () => report(await api.import())}
            >
              <Upload />
              {t('dict.deck.file.import')}
            </Button>
          </div>
          {notice && (
            <p
              role="status"
              className="text-muted-foreground text-xs"
              data-testid="deck-file-notice"
            >
              {notice}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export type FlashcardsTab = 'review' | 'quiz' | 'speak' | 'cards' | 'play' | 'stats'
type Tab = FlashcardsTab
/** Play is per set: "All cards" has no game. */
const tabsFor = (setId: number | null): Tab[] =>
  setId === null
    ? ['review', 'quiz', 'speak', 'cards', 'stats']
    : ['review', 'quiz', 'speak', 'cards', 'play', 'stats']

/**
 * Flashcards page (IA §5, ENGC-270/271): sets on the left; the chosen set (or all cards) on the
 * right, with Review, Quiz, Speak (ENGC-277), Cards and Stats.
 */
export function Flashcards({
  setId,
  onSetChange,
  drillRootId,
  rootDrillUnavailable = false,
  onDrillExit,
  initialTab = 'review',
}: {
  /** null for "All cards". */
  setId: number | null
  onSetChange: (id: number | null) => void
  drillRootId: number | null
  /** A root drill was asked for, but roots only exist for English. */
  rootDrillUnavailable?: boolean
  onDrillExit: () => void
  initialTab?: FlashcardsTab
}) {
  const { t } = useTranslation()
  const api = useDeckApi()
  const layout = useLayout()
  const name = useSetName()
  const [sets, setSets] = useState<Load<DeckSet[]>>({ status: 'loading' })
  const [stats, setStats] = useState<Load<DeckStats>>({ status: 'loading' })
  const [allCards, setAllCards] = useState(0)
  const [version, setVersion] = useState(0)
  // The version the shown sets list was fetched for, so a list older than a refresh is not trusted.
  const [setsVersion, setSetsVersion] = useState(-1)
  const [tab, setTab] = useState<Tab>(initialTab)
  const [dialog, setDialog] = useState<'new' | 'rename' | null>(null)
  const [deleting, setDeleting] = useState<DeckSet | null>(null)
  const [newCard, setNewCard] = useState(false)
  const [aiSet, setAiSet] = useState(false)
  const [importing, setImporting] = useState<DeckSetImportPreview | null>(null)
  /** What the last export or import did, shown under the title of the set it was about. */
  const [shareNotice, setShareNotice] = useState<{
    text: string
    error?: boolean
    setId: number | null
  } | null>(null)

  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    let live = true
    api.sets().then(
      (value) => {
        if (!live) return
        setSets({ status: 'ready', value })
        setSetsVersion(version)
      },
      () => live && setSets({ status: 'error' }),
    )
    api.stats().then(
      (value) => live && setAllCards(value.total),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [api, version])
  useEffect(() => {
    let live = true
    api.stats(setId === null ? undefined : { setId }).then(
      (value) => live && setStats({ status: 'ready', value }),
      () => live && setStats({ status: 'error' }),
    )
    return () => {
      live = false
    }
  }, [api, setId, version])

  const list = sets.status === 'ready' ? sets.value : []
  const current = setId === null ? null : (list.find((s) => s.id === setId) ?? null)
  // A set that no longer exists (deleted elsewhere) falls back to all cards. Only a list fetched
  // after the latest refresh counts: a set created a moment ago is not in the older one yet.
  const fresh = sets.status === 'ready' && setsVersion === version
  useEffect(() => {
    if (fresh && setId !== null && !current) onSetChange(null)
  }, [fresh, setId, current, onSetChange])
  useEffect(() => {
    if (drillRootId !== null) setTab('review')
  }, [drillRootId])
  useEffect(() => {
    if (setId === null) setTab((current) => (current === 'play' ? 'review' : current))
  }, [setId])

  const exportSet = async (set: DeckSet): Promise<void> => {
    try {
      const res = await api.exportSet({ id: set.id })
      if (res.status === 'exported')
        setShareNotice({
          text: t('dict.deck.share.exported', { count: res.count, path: res.path }),
          setId: set.id,
        })
      else if (res.status === 'tooBig')
        setShareNotice({
          text: t(`dict.deck.share.exportTooBig.${res.code}`),
          error: true,
          setId: set.id,
        })
      else if (res.status === 'error')
        setShareNotice({ text: t('dict.deck.share.exportFailed'), error: true, setId: set.id })
    } catch {
      setShareNotice({ text: t('dict.deck.share.exportFailed'), error: true, setId: set.id })
    }
  }
  const openImport = async (): Promise<void> => {
    try {
      const res = await api.openImport()
      if (res.status === 'preview') setImporting(res)
      else if (res.status === 'error')
        setShareNotice({ text: t(`dict.deck.share.error.${res.code}`), error: true, setId })
    } catch {
      setShareNotice({ text: t('dict.deck.share.error.READ_FAILED'), error: true, setId })
    }
  }

  const empty = stats.status === 'ready' && stats.value.total === 0
  const deckEmpty = setId === null && empty
  const title = current ? name(current) : t('dict.deck.sets.allCards')

  return (
    <div
      className={cn(
        'grid h-full divide-x',
        layout === 'compact' ? 'grid-cols-[200px_1fr]' : 'grid-cols-[260px_1fr]',
      )}
      data-testid="flashcards"
    >
      <Pane title={t('dict.deck.sets.title')}>
        {sets.status === 'error' ? (
          <p role="alert" className="text-destructive text-sm">
            {t('dict.deck.failed')}
          </p>
        ) : (
          <SetList
            sets={list}
            totalCards={allCards}
            selected={setId}
            onSelect={(id) => {
              onSetChange(id)
              if (drillRootId !== null) onDrillExit()
            }}
            onCreate={() => setDialog('new')}
            onCreateWithAi={() => setAiSet(true)}
            onImport={() => void openImport()}
          />
        )}
      </Pane>
      <Pane
        title={title}
        actions={
          current && (
            <div className="flex gap-1">
              <Button
                size="xs"
                variant="ghost"
                data-testid="deck-set-export"
                aria-label={t('dict.deck.share.exportLabel', { name: name(current) })}
                disabled={current.cards === 0}
                onClick={() => void exportSet(current)}
              >
                <FileDown />
                {t('dict.deck.share.export')}
              </Button>
              <Button
                size="xs"
                variant="ghost"
                data-testid="deck-set-rename"
                onClick={() => setDialog('rename')}
              >
                <Pencil />
                {t('dict.deck.sets.rename')}
              </Button>
              {!current.isDefault && (
                <Button
                  size="xs"
                  variant="ghost"
                  data-testid="deck-set-delete-open"
                  onClick={() => setDeleting(current)}
                >
                  <Trash2 />
                  {t('dict.deck.sets.delete')}
                </Button>
              )}
            </div>
          )
        }
        bodyClassName="px-0"
      >
        {rootDrillUnavailable && (
          <p
            role="note"
            className="text-muted-foreground mx-4 mb-2 text-sm"
            data-testid="deck-drill-unavailable"
          >
            {t('dict.deck.drillEnglishOnly')}
          </p>
        )}
        {shareNotice?.setId === setId && (
          <p
            role={shareNotice.error ? 'alert' : 'status'}
            className={cn(
              'mx-4 mb-2 text-sm wrap-break-word',
              shareNotice.error ? 'text-destructive' : 'text-muted-foreground',
            )}
            data-testid="deck-share-notice"
          >
            {shareNotice.text}
          </p>
        )}
        {current?.description && (
          <p className="text-muted-foreground mx-4 mb-2 text-sm">{current.description}</p>
        )}
        {deckEmpty ? (
          <div className="space-y-3 p-4">
            <p className="text-muted-foreground text-sm" data-testid="deck-empty">
              {t('dict.deck.empty')}
            </p>
            <Button size="sm" data-testid="deck-card-new" onClick={() => setNewCard(true)}>
              <Plus />
              {t('dict.deck.cardForm.newTitle')}
            </Button>
          </div>
        ) : (
          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-0">
            <TabsList className="mx-4">
              {tabsFor(setId).map((k) => (
                <TabsTrigger key={k} value={k} data-testid={`deck-tab-${k}`}>
                  {t(`dict.deck.tab.${k}`)}
                </TabsTrigger>
              ))}
            </TabsList>
            <TabsContent value="review">
              {empty ? (
                <p className="text-muted-foreground p-4 text-sm" data-testid="deck-set-empty">
                  {t('dict.deck.sets.empty')}
                </p>
              ) : (
                <ReviewPane
                  setId={setId}
                  drillRootId={drillRootId}
                  onDrillExit={onDrillExit}
                  onChanged={refresh}
                />
              )}
            </TabsContent>
            <TabsContent value="quiz">
              {empty ? (
                <p className="text-muted-foreground p-4 text-sm">{t('dict.deck.sets.empty')}</p>
              ) : (
                <QuizPane setId={setId} onAnswered={refresh} />
              )}
            </TabsContent>
            <TabsContent value="speak">
              <SetSpeak setId={setId} version={version} />
            </TabsContent>
            <TabsContent value="cards">
              <CardList
                setId={setId}
                sets={list}
                version={version}
                onChanged={refresh}
                emptyText={t('dict.deck.sets.empty')}
              />
            </TabsContent>
            {setId !== null && (
              <TabsContent value="play">
                <SetPlay setId={setId} version={version} />
              </TabsContent>
            )}
            <TabsContent value="stats">
              <StatsPane stats={stats} withFiles={setId === null} onImported={refresh} />
            </TabsContent>
          </Tabs>
        )}
        {deckEmpty && (
          <div className="px-4">
            <StatsPane stats={stats} withFiles onImported={refresh} />
          </div>
        )}
      </Pane>
      <CardDialog open={newCard} onOpenChange={setNewCard} onSaved={refresh} />
      <AiSetDialog
        open={aiSet}
        onOpenChange={setAiSet}
        onCreated={(created) => {
          refresh()
          onSetChange(created.id)
        }}
      />
      <ImportSetDialog
        preview={importing}
        onOpenChange={(open) => !open && setImporting(null)}
        onImported={(created, text) => {
          refresh()
          onSetChange(created.id)
          setShareNotice({ text, setId: created.id })
        }}
      />
      <SetDialog
        open={dialog !== null}
        set={dialog === 'rename' ? (current ?? undefined) : undefined}
        onOpenChange={(open) => !open && setDialog(null)}
        onSaved={(saved) => {
          refresh()
          onSetChange(saved.id)
        }}
      />
      <DeleteSetDialog
        set={deleting}
        defaultSet={list.find((s) => s.isDefault)}
        onOpenChange={(open) => !open && setDeleting(null)}
        onDeleted={() => {
          onSetChange(null)
          refresh()
        }}
      />
    </div>
  )
}
