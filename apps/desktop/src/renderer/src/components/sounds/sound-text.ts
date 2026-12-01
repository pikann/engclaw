import { useTranslation } from 'react-i18next'
import { SOUND_LANDS, type Sound, type SoundLandId } from '@engclaw/game'
import { usePronunciationGuide } from '@/lib/learning-language'

/** "World 1 · Pop sounds" */
export function useWorldName(): (land: SoundLandId) => string {
  const { t } = useTranslation()
  return (land) =>
    t('screens.game.world', {
      n: SOUND_LANDS.findIndex((l) => l.id === land) + 1,
      name: t(`ipaLearning.land.${land}.name`),
    })
}

/** How to make the sound, in the learner's pronunciation guide language. */
export function useSoundTip(sound: Sound): { text: string; language: string } {
  const { language, t } = usePronunciationGuide()
  return {
    language,
    text: t(
      sound.ipa === 'dʒ' ? 'englishGuide.dzhTip' : `pronunciation.englishSounds.${sound.ipa}`,
    ),
  }
}
