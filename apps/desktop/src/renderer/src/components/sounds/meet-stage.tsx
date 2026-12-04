import { useEffect, useRef, useState } from 'react'
import { Play, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Sound } from '@engclaw/game'
import type { SoundProgressEntry } from '@engclaw/ipc-contract'
import { ArticulationView } from '@/components/articulation-view'
import { HearReference } from '@/components/hear-reference'
import { ResultSection } from '@/components/result-sidebar'
import { ChapterPanes } from '@/components/sounds/chapter-chrome'
import { SoundCard } from '@/components/sounds/sound-card'
import { useSoundTip } from '@/components/sounds/sound-text'
import { Button } from '@/components/ui/button'
import { StarRating } from '@/components/ui/game'
import { ipaPhones } from '@/lib/articulation'
import { usePronunciationGuide } from '@/lib/learning-language'
import { lineSounds, voicedSpan, type Playback } from '@/lib/mouth-sync'

/** Chapters whose sound is easily confused with a close vowel, and what to listen for. */
const COMPARISONS: Record<
  string,
  { tip: string; first: [string, string]; second: [string, string] }
> = {
  strut: { tip: 'stress', first: ['ʌ', 'cup'], second: ['ə', 'about'] },
  comma: { tip: 'stress', first: ['ʌ', 'cup'], second: ['ə', 'about'] },
  nurse: { tip: 'rhoticStress', first: ['ɝ', 'bird'], second: ['ɚ', 'teacher'] },
}

interface PlaybackEvents {
  onPlaybackStart: (playback: Playback) => void
  onPlaybackStop: () => void
}

/** The mouth diagram's movement: replayed alone, or placed on a clip as it plays. */
function useMeetMouth(sound: Sound) {
  const own = ipaPhones(sound.ipa)
  const [cue, setCue] = useState<{
    phones: readonly string[]
    playId: number
    stopId: number
    delayMs?: number
    durationMs?: number
  }>({ phones: own, playId: 0, stopId: 0 })
  const latest = useRef(0)

  // Looked up ahead, so the first "Hear the word" moves as soon as it speaks.
  useEffect(() => {
    void lineSounds(sound.example).catch(() => undefined)
  }, [sound.example])

  const move = (phones: readonly string[], span?: ReturnType<typeof voicedSpan>): void =>
    setCue((c) => ({ phones, playId: c.playId + 1, stopId: c.stopId, ...span }))

  const onPlaybackStart = (playback: Playback): void => {
    const mine = ++latest.current
    const span = voicedSpan(playback)
    if (playback.ipa) return move(ipaPhones(playback.text), span)
    const started = performance.now()
    void lineSounds(playback.text).then(
      (words) => {
        if (mine !== latest.current) return
        // Time spent looking the word up has already passed in the clip.
        const late = performance.now() - started
        move(
          words.flatMap((w) => w.sounds),
          {
            delayMs: Math.max(0, span.delayMs - late),
            durationMs: Math.max(1, span.durationMs - Math.max(0, late - span.delayMs)),
          },
        )
      },
      () => undefined,
    )
  }
  const onPlaybackStop = (): void => {
    latest.current++
    setCue((c) => ({ ...c, stopId: c.stopId + 1 }))
  }
  const replay = (): void => {
    latest.current++
    move(own)
  }
  return { view: { ...cue, holdPhones: own }, replay, events: { onPlaybackStart, onPlaybackStop } }
}

function VowelComparison({ sound, events }: { sound: Sound; events: PlaybackEvents }) {
  const { t } = useTranslation()
  const { language, t: guideT } = usePronunciationGuide()
  const pair = COMPARISONS[sound.id]
  if (!pair) return null
  const [first, firstWord] = pair.first
  const [second, secondWord] = pair.second
  return (
    <div className="bg-muted/50 space-y-2 rounded-lg p-3" data-testid="ipa-vowel-comparison">
      <h4 className="text-sm font-semibold">{t('englishGuide.vowelComparison')}</h4>
      <p className="text-sm" lang={language}>
        {guideT(`englishGuide.vowelContrast.${pair.tip}`)}
      </p>
      <HearReference
        text={firstWord}
        ipaExample={first}
        label={t('englishGuide.hearWordSound', { word: firstWord, sound: first })}
        testId="ipa-vowel-comparison-first"
        {...events}
        alternate={{
          text: secondWord,
          ipaExample: second,
          label: t('englishGuide.hearWordSound', { word: secondWord, sound: second }),
        }}
      />
    </div>
  )
}

/** First stage: what the sound looks like, how to make it and how it sounds. */
export function MeetStage({
  sound,
  best,
  onStart,
}: {
  sound: Sound
  best: SoundProgressEntry | null
  onStart: () => void
}) {
  const { t } = useTranslation()
  const tip = useSoundTip(sound)
  const mouth = useMeetMouth(sound)
  return (
    <ChapterPanes
      testId="sound-meet"
      label={t('ipaLearning.plan')}
      side={
        <ResultSection title={t('ipaLearning.plan')}>
          <ol className="list-decimal space-y-2 ps-5 text-sm">
            <li>{t('ipaLearning.planListen')}</li>
            <li>
              {t('ipaLearning.planSay')}{' '}
              <span className="text-muted-foreground" lang="en">
                {sound.words.join(', ')}
              </span>
            </li>
            <li>
              {t('ipaLearning.planBoss')}{' '}
              <span className="text-muted-foreground" lang="en">
                {sound.sentence}
              </span>
            </li>
          </ol>
          {best && (
            <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
              {t('screens.game.best')}
              <StarRating stars={best.stars} size="sm" />
            </p>
          )}
        </ResultSection>
      }
    >
      <SoundCard sound={sound} {...mouth.events}>
        {sound.variants.map((v) => (
          <div key={v.ipa} className="space-y-1 text-sm" data-testid="sound-variant">
            <p>{t(`ipaLearning.variant.${v.accent}`, { sound: v.ipa, word: v.example })}</p>
            <HearReference
              variant="ghost"
              text={v.ipa}
              ipa
              label={t('englishGuide.hearSound', { sound: v.ipa })}
              {...mouth.events}
            />
          </div>
        ))}
      </SoundCard>
      <div className="bg-card border-input space-y-3 rounded-xl border p-5">
        <h3 className="text-base font-semibold">{t('ipaLearning.howTo')}</h3>
        <p className="text-sm" lang={tip.language}>
          {tip.text}
        </p>
        <ArticulationView {...mouth.view} />
        <Button
          size="sm"
          variant="outline"
          data-testid="sound-replay-motion"
          onClick={mouth.replay}
        >
          <RotateCcw />
          {t('mandarinGuide.replayMotion')}
        </Button>
        <VowelComparison sound={sound} events={mouth.events} />
      </div>
      <div className="flex justify-center">
        <Button size="lg" data-testid="sound-start" onClick={onStart}>
          <Play />
          {t('ipaLearning.startListening')}
        </Button>
      </div>
    </ChapterPanes>
  )
}
