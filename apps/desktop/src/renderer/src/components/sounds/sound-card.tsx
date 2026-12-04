import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Sound } from '@engclaw/game'
import { HearReference } from '@/components/hear-reference'
import type { Playback } from '@/lib/mouth-sync'

/** The chapter's sound, set like the target of a game chapter. */
export function SoundCard({
  sound,
  onPlaybackStart,
  onPlaybackStop,
  children,
}: {
  sound: Sound
  onPlaybackStart?: (playback: Playback) => void
  onPlaybackStop?: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="bg-card border-input space-y-3 rounded-xl border p-5">
      <p className="text-4xl leading-snug font-semibold">
        <span lang="en-fonipa">
          /<span data-testid="sound-symbol">{sound.ipa}</span>/
        </span>
      </p>
      <p className="text-muted-foreground text-lg">
        {t('ipaLearning.asIn')} <span lang="en">{sound.example}</span>
      </p>
      <HearReference
        text={sound.ipa}
        ipa
        label={t('englishGuide.hearSound', { sound: sound.ipa })}
        alternate={{
          text: sound.example,
          label: t('englishGuide.hearWord', { word: sound.example }),
        }}
        onPlaybackStart={onPlaybackStart}
        onPlaybackStop={onPlaybackStop}
      />
      {children}
    </div>
  )
}
