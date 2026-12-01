import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useBlocker, useNavigate, useParams } from 'react-router'
import {
  lineDone,
  newSoundRun,
  nextSound,
  previousSound,
  soundById,
  soundRunReducer,
  soundRunResult,
  soundState,
  type Sound,
  type SoundRun,
} from '@engclaw/game'
import type { SoundProgressEntry } from '@engclaw/ipc-contract'
import { ChapterHeader } from '@/components/sounds/chapter-chrome'
import { CompleteStage } from '@/components/sounds/complete-stage'
import { ListenStage, ListenTracker } from '@/components/sounds/listen-stage'
import { MeetStage } from '@/components/sounds/meet-stage'
import { SpeakStage } from '@/components/sounds/speak-stage'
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
import { Button } from '@/components/ui/button'
import { AttemptTracker } from '@/components/ui/game'
import { LAST_SOUND_KEY } from '@/lib/ipa-learning'

function Blocked({ message, testId }: { message: string; testId: string }) {
  const { t } = useTranslation()
  return (
    <section className="mx-auto max-w-2xl space-y-3 p-6" data-testid={testId}>
      <p>{message}</p>
      <Button asChild variant="outline">
        <Link to="/sounds">{t('screens.game.backToMap')}</Link>
      </Button>
    </section>
  )
}

export function SoundChapterPage() {
  const { id = '' } = useParams()
  // Keyed so that going to the next sound starts a fresh run.
  return <Loader key={id} id={id} />
}

function Loader({ id }: { id: string }) {
  const { t } = useTranslation()
  const sound = soundById(id)
  const [progress, setProgress] = useState<SoundProgressEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    window.engclaw.sounds.progress().then(
      (r) => live && setProgress(r.progress),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [])

  if (!sound) return <Blocked testId="sound-not-found" message={t('ipaLearning.notFound')} />
  if (failed) return <Blocked testId="sound-load-failed" message={t('ipaLearning.loadFailed')} />
  if (!progress)
    return (
      <p role="status" className="p-6">
        {t('ipaLearning.loading')}
      </p>
    )
  const passed = new Set(progress.map((e) => e.sound))
  if (soundState(sound.id, passed) === 'locked')
    return (
      <Blocked
        testId="sound-locked"
        message={t('ipaLearning.passFirst', { sound: previousSound(sound.id)?.ipa })}
      />
    )
  return <ChapterPlay sound={sound} progress={progress} />
}

/** Progress within the stage, as a game chapter shows it. */
function StageTracker({ run }: { run: SoundRun }) {
  if (run.stage === 'listen') return <ListenTracker run={run} />
  if (run.stage !== 'say') return null
  const passed = run.words.length - run.queue.length + (lineDone(run) ? 1 : 0)
  return (
    <div className="flex items-center gap-2">
      <AttemptTracker correct={passed} active={!lineDone(run)} />
      <span className="text-sm tabular-nums" aria-hidden="true" data-testid="sound-count">
        {passed}/{run.words.length}
      </span>
    </div>
  )
}

function ChapterPlay({ sound, progress }: { sound: Sound; progress: SoundProgressEntry[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [{ run, attempt }, dispatch] = useReducer(
    (
      state: { run: SoundRun; attempt: number },
      event: Parameters<typeof soundRunReducer>[1] | { type: 'replay' },
    ) =>
      event.type === 'replay'
        ? { run: newSoundRun(sound), attempt: state.attempt + 1 }
        : { ...state, run: soundRunReducer(state.run, event) },
    null,
    () => ({ run: newSoundRun(sound), attempt: 0 }),
  )
  const result = soundRunResult(run)
  const [saved, setSaved] = useState<{ attempt: number; newBest: boolean } | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const recorded = useRef<number | null>(null)

  useEffect(() => {
    window.localStorage.setItem(LAST_SOUND_KEY, sound.id)
  }, [sound.id])

  const save = useCallback(() => {
    if (!result) return
    setSaveFailed(false)
    window.engclaw.sounds.record({ sound: sound.id, ...result }).then(
      (r) => setSaved({ attempt, newBest: r.improved && r.previous !== null }),
      (e: unknown) => {
        console.error('[sounds] record failed', e)
        setSaveFailed(true)
      },
    )
  }, [result, sound.id, attempt])

  useEffect(() => {
    if (!result || recorded.current === attempt) return
    recorded.current = attempt
    save()
  }, [result, attempt, save])

  const inProgress = run.stage !== 'meet' && run.stage !== 'done'
  const blocker = useBlocker(inProgress)

  const passed = new Set(progress.map((e) => e.sound))
  if (result) passed.add(sound.id)
  // The next chapter only opens once this one is stored.
  const next = saved ? nextSound(passed, sound.id) : null

  return (
    <section className="flex h-full flex-col" data-testid="sound-chapter" data-stage={run.stage}>
      <ChapterHeader
        sound={sound}
        stage={run.stage}
        tracker={<StageTracker run={run} />}
        onLeave={() => void navigate('/sounds')}
      />
      {run.stage === 'meet' && (
        <MeetStage
          sound={sound}
          best={progress.find((e) => e.sound === sound.id) ?? null}
          onStart={() => dispatch({ type: 'start' })}
        />
      )}
      {run.stage === 'listen' && <ListenStage key={attempt} run={run} send={dispatch} />}
      {(run.stage === 'say' || run.stage === 'boss') && (
        <SpeakStage key={`${attempt}-${run.stage}`} sound={sound} run={run} send={dispatch} />
      )}
      {result && (
        <CompleteStage
          sound={sound}
          run={run}
          result={result}
          next={next}
          newBest={saved?.attempt === attempt && saved.newBest}
          saveFailed={saveFailed}
          onSaveRetry={save}
          onReplay={() => {
            setSaveFailed(false)
            dispatch({ type: 'replay' })
          }}
        />
      )}

      <AlertDialog open={blocker.state === 'blocked'}>
        <AlertDialogContent data-testid="sound-leave-dialog" className="w-120">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('screens.game.leaveTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('ipaLearning.leaveBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              variant="outline"
              data-testid="sound-leave-confirm"
              onClick={() => blocker.state === 'blocked' && blocker.proceed()}
            >
              {t('screens.game.leave')}
            </AlertDialogAction>
            <AlertDialogCancel
              variant="default"
              data-testid="sound-leave-stay"
              onClick={() => blocker.state === 'blocked' && blocker.reset()}
            >
              {t('screens.game.stay')}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
