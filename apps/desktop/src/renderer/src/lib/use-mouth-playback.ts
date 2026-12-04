import { useCallback, useState } from 'react'
import type { Playback } from './mouth-sync'

export interface MouthPlayback {
  playId: number
  stopId: number
  clip: Playback | null
}

/** Passes what a "Hear it" button is playing on to a `MouthPanel`. */
export function useMouthPlayback() {
  const [playback, setPlayback] = useState<MouthPlayback>({ playId: 0, stopId: 0, clip: null })
  const onPlaybackStart = useCallback(
    (clip: Playback) => setPlayback((p) => ({ ...p, playId: p.playId + 1, clip })),
    [],
  )
  const onPlaybackStop = useCallback(() => setPlayback((p) => ({ ...p, stopId: p.stopId + 1 })), [])
  return { playback, onPlaybackStart, onPlaybackStop }
}
