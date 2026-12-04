import { useCallback, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ArticulationView } from '@/components/articulation-view'
import { Button } from '@/components/ui/button'
import { voicedSpan, type Playback } from '@/lib/mouth-sync'

interface Cue {
  phones: readonly string[]
  playId: number
  stopId: number
  delayMs?: number
  durationMs?: number
  /** Placed on a playing clip, so it ends when the clip is cut short. */
  onClip: boolean
}

/**
 * The mouth beside a pronunciation guide: still until a word is picked or something is heard. It
 * moves through what a "Hear it" button is playing, in time with the voice.
 */
export function useGuideMouth() {
  const [cue, setCue] = useState<Cue>({ phones: [], playId: 0, stopId: 0, onClip: false })
  const move = useCallback(
    (phones: readonly string[], clip?: Playback) =>
      setCue(({ playId, stopId }) => ({
        phones,
        playId: playId + 1,
        stopId,
        ...(clip ? voicedSpan(clip) : {}),
        onClip: !!clip,
      })),
    [],
  )
  // A movement picked since the clip started is left to finish.
  const stop = useCallback(() => setCue((c) => (c.onClip ? { ...c, stopId: c.stopId + 1 } : c)), [])
  return { cue, move, stop }
}

export function GuideMouth({
  cue,
  onReplay,
  showProfile = false,
}: {
  cue: Cue
  onReplay: () => void
  showProfile?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-2" data-testid="guide-mouth">
      <ArticulationView {...cue} showProfile={showProfile} />
      <Button type="button" size="sm" variant="outline" onClick={onReplay}>
        <RotateCcw />
        {t('mandarinGuide.replayMotion')}
      </Button>
    </div>
  )
}
