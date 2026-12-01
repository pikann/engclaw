import { useState } from 'react'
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

/** Chapters whose sound is easily confused with a close vowel, and what to listen for. */
const COMPARISONS: Record<
  string,
  { tip: string; first: [string, string]; second: [string, string] }
> = {
  strut: { tip: 'stress', first: ['ʌ', 'cup'], second: ['ə', 'about'] },
  comma: { tip: 'stress', first: ['ʌ', 'cup'], second: ['ə', 'about'] },
  nurse: { tip: 'rhoticStress', first: ['ɝ', 'bird'], second: ['ɚ', 'teacher'] },
}

function VowelComparison({ sound }: { sound: Sound }) {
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
  const [playId, setPlayId] = useState(0)
  const move = (): void => setPlayId((id) => id + 1)
  return (
    <ChapterPanes
      testId="sound-meet"
      label={t('ipaLearning.plan')}
      side={
        <ResultSection title={t('ipaLearning.plan')}>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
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
      <SoundCard sound={sound} onPlaybackStart={move}>
        {sound.variants.map((v) => (
          <div key={v.ipa} className="space-y-1 text-sm" data-testid="sound-variant">
            <p>{t(`ipaLearning.variant.${v.accent}`, { sound: v.ipa, word: v.example })}</p>
            <HearReference
              variant="ghost"
              text={v.ipa}
              ipa
              label={t('englishGuide.hearSound', { sound: v.ipa })}
            />
          </div>
        ))}
      </SoundCard>
      <div className="bg-card border-input space-y-3 rounded-xl border p-5">
        <h3 className="text-base font-semibold">{t('ipaLearning.howTo')}</h3>
        <p className="text-sm" lang={tip.language}>
          {tip.text}
        </p>
        <ArticulationView phones={ipaPhones(sound.ipa)} playId={playId} holdPose />
        <Button size="sm" variant="outline" onClick={move}>
          <RotateCcw />
          {t('mandarinGuide.replayMotion')}
        </Button>
        <VowelComparison sound={sound} />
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
