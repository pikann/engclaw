import { useId, type ReactNode } from 'react'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Ear,
  Hand,
  Lightbulb,
  Loader2,
  Mic,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Smile,
  Square,
  Volume2,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ArticulationView } from '@/components/articulation-view'
import { RecordButton } from '@/components/record-button'
import { AppShell, layoutOf } from '@/components/screens/shell'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ClickableWord } from '@/components/ui/clickable-word'
import {
  CaptionsToggle,
  HiddenCaptions,
  MessageBubble,
  TurnStateIndicator,
} from '@/components/ui/conversation'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

export type CoachingState =
  | 'clear'
  | 'question'
  | 'ignored'
  | 'confirmed'
  | 'mouth'
  | 'tryRecording'
  | 'tryChecking'
  | 'tryGood'
  | 'tryStill'
  | 'edit'
  | 'suggest'
  | 'noSimilar'
  | 'rechecking'
  | 'mismatch'
  | 'failed'
  | 'corrected'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'captionsOff'
  | 'noModels'
  | 'analysisFailed'
  | 'reopened'

const SOUND = 'θ'
const WORD = 'three'
const HEARD = 'tree'

/** Sample sentences are the learning language: isolated so a right-to-left screen keeps their order. */
const English = ({ children }: { children: ReactNode }) => (
  <bdi lang="en" dir="ltr">
    {children}
  </bdi>
)

/** The learner's bubble. A marked word is a button: underline and icon, never colour alone. */
function Said({ word, marked }: { word: string; marked: boolean }) {
  const { t } = useTranslation()
  return (
    <MessageBubble role="user">
      <English>
        I read{' '}
        {marked ? (
          <ClickableWord
            className="decoration-primary-foreground inline-flex items-center gap-1 decoration-wavy"
            aria-label={t('screens.coaching.marked', { word })}
          >
            {word}
            <Ear aria-hidden="true" className="size-3" />
          </ClickableWord>
        ) : (
          word
        )}{' '}
        books last month
      </English>
    </MessageBubble>
  )
}

/** Sits under the learner's bubble, on its side of the conversation. */
const Under = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('flex flex-col items-end gap-1.5', className)}>{children}</div>
)

function NotSaid() {
  const { t } = useTranslation()
  return (
    <Button variant="ghost" size="sm" className="text-muted-foreground h-7 text-xs">
      <Pencil aria-hidden="true" />
      {t('screens.coaching.notSaid')}
    </Button>
  )
}

function Question() {
  const { t } = useTranslation()
  const id = useId()
  return (
    <Under>
      <div
        role="group"
        aria-labelledby={id}
        className="bg-card flex max-w-[56ch] flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-3 py-2"
        data-testid="question"
      >
        <div className="min-w-0 flex-1 basis-52">
          <p id={id} className="text-sm font-medium">
            {t('screens.coaching.question', { word: HEARD })}
          </p>
          <p className="text-muted-foreground text-xs">{t('screens.coaching.questionWhy')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm">
            <Play aria-hidden="true" />
            {t('screens.coaching.playMine')}
          </Button>
          <Button size="sm">
            <Check aria-hidden="true" />
            {t('screens.coaching.yes')}
          </Button>
          <Button size="sm" variant="outline">
            <X aria-hidden="true" />
            {t('screens.coaching.no')}
          </Button>
        </div>
      </div>
      <NotSaid />
    </Under>
  )
}

type Try = 'idle' | 'recording' | 'checking' | 'good' | 'still'

function SoundPanel({
  word,
  attempt = 'idle',
  meant = false,
  mine = true,
  editable = true,
  showMouth = false,
}: {
  word: string
  attempt?: Try
  /** The learner corrected the transcript, so both words are known. */
  meant?: boolean
  /** The recording of the message is still in memory. */
  mine?: boolean
  editable?: boolean
  showMouth?: boolean
}) {
  const { t } = useTranslation()
  const ipa = word === WORD ? 'θɹi' : 'tɹi'
  const sound = word === WORD ? SOUND : 'ɹ'
  const tip = word === WORD ? 'Th' : 'R'
  const mouth = useId()
  return (
    <Under>
      <section
        aria-label={t('ds.card.pronunciation')}
        className="bg-card w-full max-w-[60ch] space-y-2 rounded-lg border p-3"
        data-testid="sound-panel"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="rounded-full"
              aria-label={`${t('ds.card.hearIt')}: ${word}`}
            >
              <Volume2 />
            </Button>
            <p className="text-lg font-semibold">
              <English>{word}</English>
            </p>
            <span
              lang="en-fonipa"
              dir="ltr"
              className="bg-success-soft text-success-soft-foreground rounded-md px-2 py-0.5 font-mono text-sm"
            >
              /{ipa}/
            </span>
          </div>
          <p className="text-sm font-medium">
            {meant
              ? t('screens.coaching.meant', { word, heard: HEARD })
              : t('screens.coaching.unclear', { sound })}
          </p>
          <p className="bg-muted/60 flex items-start gap-2 rounded-md px-3 py-2 text-sm">
            <Lightbulb
              aria-hidden="true"
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
            />
            <span>
              {t(`screens.coaching.tip${tip}`)} {t(`screens.coaching.like${tip}`)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={attempt === 'recording' ? 'live' : 'default'}
            disabled={attempt === 'checking'}
          >
            {attempt === 'recording' ? (
              <Square />
            ) : attempt === 'checking' ? (
              <Loader2 className="motion-safe:animate-spin" />
            ) : (
              <Mic />
            )}
            {t(
              attempt === 'recording'
                ? 'screens.coaching.stopTry'
                : attempt === 'checking'
                  ? 'screens.coaching.checkingTry'
                  : 'screens.coaching.tryAgain',
            )}
          </Button>
          {mine && (
            <Button variant="outline" size="sm">
              <Play aria-hidden="true" />
              {t('screens.coaching.playMine')}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showMouth}
            aria-controls={showMouth ? mouth : undefined}
          >
            <Smile aria-hidden="true" />
            {t(showMouth ? 'screens.coaching.hideMouth' : 'screens.coaching.showMouth')}
          </Button>
          <Button variant="ghost" size="sm" className="ms-auto">
            <X aria-hidden="true" />
            {t('screens.coaching.hide')}
          </Button>
        </div>
        {showMouth && (
          <div id={mouth} dir="ltr">
            <ArticulationView phones={[sound]} holdPhones={[sound]} playId={0} />
          </div>
        )}
        {(attempt === 'good' || attempt === 'still') && (
          <p
            role="status"
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-2 text-sm',
              attempt === 'good'
                ? 'bg-success-soft text-success-soft-foreground'
                : 'bg-warning-soft text-warning-soft-foreground',
            )}
          >
            {attempt === 'good' ? (
              <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
            ) : (
              <RotateCcw aria-hidden="true" className="size-4 shrink-0" />
            )}
            {t(`screens.coaching.${attempt === 'good' ? 'tryGood' : 'tryStill'}`, { sound })}
          </p>
        )}
      </section>
      {editable && <NotSaid />}
    </Under>
  )
}

type EditMode = 'edit' | 'suggest' | 'noSimilar' | 'rechecking' | 'mismatch' | 'failed'

/** Replaces the learner's bubble while they correct it. */
function Editor({ mode }: { mode: EditMode }) {
  const { t } = useTranslation()
  const title = useId()
  const field = useId()
  const busy = mode === 'rechecking'
  const picked = mode === 'suggest' || mode === 'noSimilar'
  const value =
    mode === 'mismatch'
      ? 'The weather is lovely in the mountains'
      : mode === 'rechecking' || mode === 'failed'
        ? 'I read three books last month'
        : 'I read tree books last month'
  return (
    <section
      aria-labelledby={title}
      className="border-primary bg-card ms-auto w-full max-w-[60ch] space-y-3 rounded-lg border p-3"
      data-testid="editor"
    >
      <div>
        <h3 id={title} className="text-sm font-semibold">
          {t('screens.coaching.editTitle')}
        </h3>
        <p className="text-muted-foreground text-xs">{t('screens.coaching.editHint')}</p>
      </div>
      {(mode === 'edit' || picked) && (
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">{t('screens.coaching.pick')}</p>
          <div className="flex flex-wrap gap-1.5" dir="ltr" lang="en">
            {['I', 'read', 'tree', 'books', 'last', 'month'].map((w) => (
              <Button
                key={w}
                size="sm"
                variant={picked && w === HEARD ? 'default' : 'outline'}
                aria-pressed={picked && w === HEARD}
                className="h-7 px-2"
              >
                {w}
              </Button>
            ))}
          </div>
        </div>
      )}
      {mode === 'suggest' && (
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs">
            {t('screens.coaching.similar', { word: HEARD })}
          </p>
          <ul className="divide-border divide-y rounded-md border">
            {(
              [
                ['three', 'θɹi', 'meaningThree'],
                ['free', 'fɹi', 'meaningFree'],
                ['tee', 'ti', 'meaningTee'],
              ] as const
            ).map(([w, ipa, meaning]) => (
              <li key={w} className="flex items-center gap-1 pe-1">
                <Button variant="ghost" className="h-auto flex-1 justify-start gap-2 py-1.5">
                  <span className="font-semibold">
                    <English>{w}</English>
                  </span>
                  <span lang="en-fonipa" dir="ltr" className="text-muted-foreground font-mono">
                    /{ipa}/
                  </span>
                  <span className="text-muted-foreground truncate font-normal">
                    {t(`screens.coaching.${meaning}`)}
                  </span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('screens.coaching.hearWord', { word: w })}
                >
                  <Volume2 />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {mode === 'noSimilar' && (
        <p role="status" className="text-muted-foreground text-sm">
          {t('screens.coaching.noSimilar')}
        </p>
      )}
      <div className="space-y-1">
        <label htmlFor={field} className="text-muted-foreground text-xs">
          {t('screens.coaching.textLabel')}
        </label>
        <Textarea
          id={field}
          dir="ltr"
          lang="en"
          rows={1}
          className="min-h-9"
          defaultValue={value}
          disabled={busy}
          readOnly
        />
      </div>
      {mode === 'mismatch' && (
        <Alert className="bg-warning-soft text-warning-soft-foreground border-warning">
          {t('screens.coaching.mismatch')}
        </Alert>
      )}
      {mode === 'failed' && (
        <Alert className="bg-destructive-soft text-destructive-soft-foreground border-destructive">
          {t('screens.coaching.failed')}
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {busy && (
          <p
            role="status"
            className="text-muted-foreground me-auto flex items-center gap-2 text-sm"
          >
            <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
            {t('screens.coaching.checking')}
          </p>
        )}
        <Button variant="ghost" size="sm">
          {t(mode === 'mismatch' ? 'screens.coaching.keepEditing' : 'converse.cancel')}
        </Button>
        {mode === 'mismatch' ? (
          <Button size="sm">{t('screens.coaching.sendPlain')}</Button>
        ) : (
          <Button size="sm" disabled={busy}>
            {t(mode === 'failed' ? 'screens.coaching.retry' : 'screens.coaching.check')}
          </Button>
        )}
      </div>
    </section>
  )
}

function LearnerTurn({ state }: { state: CoachingState }) {
  const { t } = useTranslation()
  switch (state) {
    case 'edit':
    case 'suggest':
    case 'noSimilar':
    case 'rechecking':
    case 'mismatch':
    case 'failed':
      return <Editor mode={state} />
    case 'confirmed':
    case 'mouth':
    case 'tryRecording':
    case 'tryChecking':
    case 'tryGood':
    case 'tryStill':
      return (
        <div className="space-y-1.5">
          <Said word={HEARD} marked />
          <SoundPanel
            word={HEARD}
            showMouth={state === 'mouth'}
            attempt={
              state === 'confirmed' || state === 'mouth'
                ? 'idle'
                : (
                    {
                      tryRecording: 'recording',
                      tryChecking: 'checking',
                      tryGood: 'good',
                      tryStill: 'still',
                    } as const
                  )[state]
            }
          />
        </div>
      )
    case 'corrected':
      return (
        <div className="space-y-1.5">
          <Said word={WORD} marked />
          <Under>
            <Badge variant="outline">
              <Pencil aria-hidden="true" className="size-3" />
              {t('screens.coaching.edited')}
            </Badge>
          </Under>
          <SoundPanel word={WORD} meant />
        </div>
      )
    case 'reopened':
      return (
        <div className="space-y-1.5">
          <Said word={WORD} marked />
          <SoundPanel word={WORD} mine={false} editable={false} />
        </div>
      )
    case 'ignored':
      return (
        <div className="space-y-1.5">
          <Said word={HEARD} marked />
          <Under>
            <Button variant="outline" size="sm" className="h-7 rounded-full text-xs">
              {t('screens.coaching.chip', { word: HEARD, sound: 'ɹ' })}
              <ChevronDown aria-hidden="true" />
            </Button>
          </Under>
        </div>
      )
    case 'question':
      return (
        <div className="space-y-1.5">
          <Said word={HEARD} marked />
          <Question />
        </div>
      )
    case 'analysisFailed':
      return (
        <div className="space-y-1.5">
          <Said word={WORD} marked={false} />
          <Under>
            <p className="text-muted-foreground text-xs">{t('screens.coaching.analysisFailed')}</p>
            <NotSaid />
          </Under>
        </div>
      )
    default:
      return (
        <div className="space-y-1.5">
          <Said word={WORD} marked={false} />
          <Under>
            <NotSaid />
          </Under>
        </div>
      )
  }
}

function Feed({ state }: { state: CoachingState }) {
  const { t } = useTranslation()
  if (state === 'captionsOff')
    return (
      <div className="space-y-3">
        <HiddenCaptions onShow={() => undefined} />
        <div className="flex justify-center">
          <Button variant="outline" size="sm" className="rounded-full">
            <Ear aria-hidden="true" />
            {t('screens.coaching.captionsWord', { count: 1 })}
          </Button>
        </div>
      </div>
    )
  // Answering the question opens the panel without a new agent turn, so the reply stays.
  const reply =
    state === 'corrected'
      ? 'replyCoach'
      : ['clear', 'speaking', 'noModels', 'analysisFailed', 'reopened'].includes(state)
        ? 'replyClear'
        : 'replyAsk'
  return (
    <div className="space-y-3">
      <MessageBubble role="agent">
        <English>{t('screens.coaching.opening')}</English>
      </MessageBubble>
      <LearnerTurn state={state} />
      {!['listening', 'thinking'].includes(state) && (
        <MessageBubble role="agent">
          <English>{t(`screens.coaching.${reply}`)}</English>
        </MessageBubble>
      )}
    </div>
  )
}

/** The one way to add a message: the record button, as in Converse. */
function Footer({ state }: { state: CoachingState }) {
  const { t } = useTranslation()
  const listening = state === 'listening'
  const speaking = state === 'speaking'
  const thinking = state === 'thinking' || state === 'rechecking'
  return (
    <footer className="flex flex-col items-center gap-1 border-t p-2">
      <div className="flex min-h-9 flex-wrap items-center justify-center gap-3">
        {listening || thinking || speaking ? (
          !listening && <TurnStateIndicator state={speaking ? 'speaking' : 'thinking'} />
        ) : (
          <p className="text-muted-foreground text-sm">{t('converse.idle')}</p>
        )}
        {speaking && (
          <Button variant="secondary" size="sm" className="rounded-full px-4">
            <Hand aria-hidden="true" />
            {t('converse.interrupt')}
          </Button>
        )}
        {(state === 'thinking' || listening) && (
          <Button variant="ghost" size="sm" className="text-muted-foreground rounded-full px-4">
            <X aria-hidden="true" />
            {t('converse.cancel')}
          </Button>
        )}
      </div>
      <RecordButton
        compact
        recording={listening}
        level={0.4}
        timer={t('ds.turn.listening')}
        disabled={thinking}
        startTestId="coaching-mic"
        stopTestId="coaching-stop"
        onStart={() => undefined}
        onStop={() => undefined}
      />
    </footer>
  )
}

export function CoachingScreen({ width, state }: { width: number; state: CoachingState }) {
  const { t } = useTranslation()
  return (
    <AppShell layout={layoutOf(width)} active="converse" title={t('screens.shell.converse')}>
      <div className="grid h-full grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <aside aria-label={t('converse.conversations')} className="border-e">
          <div className="flex items-center justify-between gap-2 border-b p-3">
            <h2 className="text-sm font-semibold">{t('converse.conversations')}</h2>
            <Button variant="ghost" size="icon" aria-label={t('converse.new')}>
              <Plus />
            </Button>
          </div>
          <p className="bg-primary-soft m-2 truncate rounded-md px-2 py-1.5 text-sm font-medium">
            <English>I read three books last month</English>
          </p>
        </aside>
        <section className="flex min-h-0 flex-col">
          <header className="flex items-center justify-between gap-3 border-b px-3 py-2">
            <h1 className="text-lg font-semibold">{t('converse.title')}</h1>
            <CaptionsToggle visible={state !== 'captionsOff'} onVisibleChange={() => undefined} />
          </header>
          {state === 'noModels' && (
            <Alert className="m-3 flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-medium">{t('screens.coaching.modelsTitle')}</p>
                <p className="text-sm">{t('screens.coaching.modelsBody')}</p>
              </div>
              <Button size="sm">{t('screens.coaching.modelsAction')}</Button>
            </Alert>
          )}
          <div
            className="min-h-0 flex-1 overflow-auto p-4"
            tabIndex={0}
            role="group"
            aria-label={t('converse.transcript')}
          >
            <Feed state={state} />
          </div>
          <Footer state={state} />
        </section>
      </div>
    </AppShell>
  )
}

export type Level = 'Off' | 'Light' | 'Balanced' | 'Detailed'

/** A row of Settings, beside the other Converse choices. */
export function FeedbackLevelSetting({ level }: { level: Level }) {
  const { t } = useTranslation()
  const label = useId()
  return (
    <div className="border-border bg-card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border px-4 py-3.5 shadow-xs">
      <div className="min-w-0 flex-1 basis-56">
        <div id={label} className="text-sm font-medium">
          {t('screens.coaching.levelLabel')}
        </div>
        <p className="text-muted-foreground mt-0.5 text-xs">{t(`screens.coaching.hint${level}`)}</p>
      </div>
      <ToggleGroup type="single" value={level} variant="outline" size="sm" aria-labelledby={label}>
        {(['Off', 'Light', 'Balanced', 'Detailed'] as const).map((v) => (
          <ToggleGroupItem key={v} value={v}>
            {t(`screens.coaching.level${v}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
