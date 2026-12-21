import { useId, useState } from 'react'
import {
  CheckCircle2,
  Lightbulb,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Smile,
  Square,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SOUNDS } from '@engclaw/game'
import type { PronunciationFinding } from '@engclaw/ipc-contract'
import { cameThrough } from '@engclaw/pronounce'
import { ArticulationView } from '@/components/articulation-view'
import { HearReference } from '@/components/hear-reference'
import { ModelDownloadDialog } from '@/components/model-download-dialog'
import { Button } from '@/components/ui/button'
import { usePronunciationGuide } from '@/lib/learning-language'
import { useTake } from '@/lib/use-take'
import { cn } from '@/lib/utils'

/** How to make the sound, in the pronunciation guide language, with everyday words that have it. */
function Tip({ target, word }: { target: string; word: string }) {
  const { t } = useTranslation()
  const guide = usePronunciationGuide()
  const sound = SOUNDS.find((s) => s.phone === target)
  const like = sound?.words.filter((w) => w.toLowerCase() !== word.toLowerCase()).slice(0, 2)
  const ipa = sound?.ipa ?? target
  return (
    <p className="bg-muted/60 flex items-start gap-2 rounded-md px-3 py-2 text-sm">
      <Lightbulb aria-hidden="true" className="text-muted-foreground mt-0.5 size-4 shrink-0" />
      <span>
        {sound && (
          <span lang={guide.language}>
            {guide.t(
              ipa === 'dʒ' ? 'englishGuide.dzhTip' : `pronunciation.englishSounds.${ipa}`,
            )}{' '}
          </span>
        )}
        {like?.length === 2 && t('converse.coaching.like', { first: like[0], second: like[1] })}
      </span>
    </p>
  )
}

/**
 * What to work on in one word: how it should sound, a tip for the unclear sound, and a try at the
 * word on its own that says whether that sound now comes through.
 */
export function ConverseSoundPanel({
  finding,
  word,
  onPlayMine,
  onTry,
  onClose,
  hearRef,
}: {
  finding: PronunciationFinding
  /** The word as written in the message. */
  word: string
  /** Plays the recording of the message; absent when it is no longer held. */
  onPlayMine?: () => void
  /** Called before the microphone opens, so nothing else plays over the try. */
  onTry: () => void
  onClose: () => void
  hearRef?: (node: HTMLDivElement | null) => void
}) {
  const { t } = useTranslation()
  // '' when no sound stood out in a corrected word: then the whole word is what is practised.
  const { target, certainty } = finding
  const [mouth, setMouth] = useState(false)
  const [clear, setClear] = useState<boolean | null>(null)
  const [download, setDownload] = useState(false)
  const mouthId = useId()
  const take = useTake(
    word,
    ({ result }) => {
      void window.engclaw.app.getSettings().then(({ pronunciationFeedback }) => {
        const reports = result.differences.phone_reports ?? []
        // Marks are not shown with feedback off; a panel left open judges as the default would.
        const level = pronunciationFeedback === 'off' ? 'balanced' : pronunciationFeedback
        setClear(cameThrough(reports, { target, certainty }, level))
      })
    },
    () => setDownload(true),
    { soundScores: true },
  )
  const recording = take.phase === 'recording'
  const checking = take.phase === 'analyzing'
  // "Mine" is the latest try once there is one, else what was said in the conversation.
  const tried = take.samples
  const playMine =
    tried || onPlayMine
      ? () => {
          if (!tried) return onPlayMine!()
          onTry()
          take.replay(tried)
        }
      : undefined

  return (
    <section
      aria-label={`${t('ds.card.pronunciation')}: ${word}`}
      className="bg-card w-full max-w-[60ch] space-y-2 rounded-lg border p-3"
      data-testid="converse-sound-panel"
    >
      <div ref={hearRef} className="flex flex-wrap items-center gap-2">
        <HearReference text={word} testId="converse-hear" />
        <p className="text-lg font-semibold">
          <bdi lang="en" dir="ltr">
            {word}
          </bdi>
        </p>
        <span
          lang="en-fonipa"
          dir="ltr"
          className="bg-success-soft text-success-soft-foreground rounded-md px-2 py-0.5 font-mono text-sm"
        >
          /{finding.ipa}/
        </span>
      </div>
      {finding.heardWord && (
        <p className="text-sm font-medium">
          {t('converse.coaching.meant', { word, heard: finding.heardWord })}
        </p>
      )}
      <p className="text-sm" data-testid="converse-sound-verdict">
        {certainty === 'none'
          ? t('converse.coaching.noSound')
          : t(certainty ? 'converse.coaching.maybe' : 'converse.coaching.unclear', {
              sound: target,
            })}
      </p>
      {target && <Tip target={target} word={word} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={recording ? 'live' : 'default'}
          disabled={checking || take.phase === 'starting'}
          data-testid="converse-try"
          onClick={() => {
            if (recording) return void take.stop()
            onTry()
            setClear(null)
            void take.start()
          }}
        >
          {recording ? (
            <Square />
          ) : checking || take.phase === 'starting' ? (
            <Loader2 className="motion-safe:animate-spin" />
          ) : (
            <Mic />
          )}
          {t(
            recording
              ? 'converse.coaching.stopTry'
              : checking
                ? 'converse.coaching.checkingTry'
                : take.phase === 'starting'
                  ? 'ds.recorder.starting'
                  : 'converse.coaching.tryAgain',
          )}
        </Button>
        {playMine && (
          <Button
            variant="outline"
            size="sm"
            disabled={recording || checking}
            data-testid="converse-play-mine"
            onClick={playMine}
          >
            <Play aria-hidden="true" />
            {t('converse.coaching.playMine')}
          </Button>
        )}
        {target && (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={mouth}
            aria-controls={mouth ? mouthId : undefined}
            data-testid="converse-mouth"
            onClick={() => setMouth((v) => !v)}
          >
            <Smile aria-hidden="true" />
            {t(mouth ? 'converse.coaching.hideMouth' : 'converse.coaching.showMouth')}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="ms-auto"
          data-testid="converse-sound-close"
          onClick={onClose}
        >
          <X aria-hidden="true" />
          {t('converse.coaching.hide')}
        </Button>
      </div>
      {mouth && (
        <div id={mouthId} dir="ltr">
          <ArticulationView phones={[target]} holdPhones={[target]} playId={0} />
        </div>
      )}
      {take.mic && (
        <p role="alert" className="text-destructive text-sm">
          {take.mic.message}
        </p>
      )}
      {take.failed && (
        <p role="alert" className="text-destructive text-sm">
          {t('converse.coaching.tryFailed')}
        </p>
      )}
      {clear !== null && take.phase === 'idle' && (
        <p
          role="status"
          data-testid="converse-try-result"
          data-clear={clear}
          className={cn(
            'flex items-center gap-2 rounded-md px-3 py-2 text-sm',
            clear
              ? 'bg-success-soft text-success-soft-foreground'
              : 'bg-warning-soft text-warning-soft-foreground',
          )}
        >
          {clear ? (
            <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <RotateCcw aria-hidden="true" className="size-4 shrink-0" />
          )}
          {target
            ? t(clear ? 'converse.coaching.tryGood' : 'converse.coaching.tryStill', {
                sound: target,
              })
            : t(clear ? 'converse.coaching.tryWordGood' : 'converse.coaching.tryWordStill', {
                word,
              })}
        </p>
      )}
      <ModelDownloadDialog
        open={download}
        onOpenChange={setDownload}
        onReady={() => {
          setDownload(false)
          take.retry()
        }}
      />
    </section>
  )
}
