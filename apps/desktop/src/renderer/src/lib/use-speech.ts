import { useLearningLanguage } from '@/lib/learning-language'
import { useCallback, useEffect, useRef, useState } from 'react'
import { playPcm } from '@/lib/audio'
import type { Playback } from '@/lib/mouth-sync'

export type SpeechPhase = 'loading' | 'playing'
export type SpeechError = 'modelMissing' | 'failed'

/**
 * Plays Kokoro audio for a text, one clip at a time. `key` identifies the control that started
 * it so each button can show its own loading/playing state; playing the same key again stops it.
 */
export function useSpeech(on?: {
  start?: (playback: Playback) => void
  /** The clip was cut short; not called when it plays to its end. */
  stop?: () => void
}) {
  const language = useLearningLanguage()
  const [active, setActive] = useState<{ key: string; phase: SpeechPhase } | null>(null)
  const [error, setError] = useState<SpeechError | null>(null)
  const handle = useRef<{ stop: () => void } | null>(null)
  const token = useRef(0)
  const last = useRef<{ key: string; text: string } | null>(null)
  const listeners = useRef(on)
  listeners.current = on

  const stop = useCallback(() => {
    token.current++
    if (handle.current) listeners.current?.stop?.()
    handle.current?.stop()
    handle.current = null
    setActive(null)
  }, [])

  const play = useCallback(
    async (key: string, text: string) => {
      if (handle.current && active?.key === key) return stop()
      stop()
      last.current = { key, text }
      const mine = token.current
      setError(null)
      setActive({ key, phase: 'loading' })
      try {
        const res = await window.engclaw.tts.speak({ text, language })
        if (token.current !== mine) return
        if (!res.ok) {
          setError(res.code === 'MODEL_MISSING' ? 'modelMissing' : 'failed')
          return setActive(null)
        }
        const h = playPcm(res.samples, res.sampleRate)
        handle.current = h
        setActive({ key, phase: 'playing' })
        listeners.current?.start?.({ text, ...res, rate: 1 })
        await h.done
      } catch {
        if (token.current === mine) setError('failed')
      } finally {
        if (token.current === mine) {
          handle.current = null
          setActive(null)
        }
      }
    },
    [active?.key, stop, language],
  )

  /** Plays the last requested clip again, e.g. once a missing model has been installed. */
  const replay = useCallback(() => {
    const l = last.current
    if (l) void play(l.key, l.text)
  }, [play])

  useEffect(() => stop, [stop])
  return { active, error, play, stop, replay }
}
