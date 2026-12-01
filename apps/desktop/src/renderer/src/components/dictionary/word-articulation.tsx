import { useTranslation } from 'react-i18next'
import { ArticulationView } from '@/components/articulation-view'
import { SoundButtons } from '@/components/sound-buttons'
import type { useWordArticulation } from '@/lib/use-word-articulation'

/** Dictionary word page: the word's sounds with the mouth and tongue animated in sync with the audio. */
export function WordArticulation({
  sounds,
  art,
}: {
  sounds: readonly string[]
  art: ReturnType<typeof useWordArticulation>
}) {
  const { t } = useTranslation()
  if (!sounds.length) return null
  return (
    <section
      aria-labelledby="dict-articulation"
      className="space-y-2"
      data-testid="word-articulation"
    >
      <h4 id="dict-articulation" className="text-sm font-semibold">
        {t('dict.articulation')}
      </h4>
      <div className="flex flex-wrap items-center gap-3">
        <ArticulationView {...art.view} />
        <p lang="en-fonipa" className="font-mono text-lg">
          <SoundButtons sounds={sounds} selected={art.selected} onPick={art.pick} />
        </p>
      </div>
    </section>
  )
}
