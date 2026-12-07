import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PronunciationResult } from '@engclaw/ipc-contract'
import { classifyMicError, micGuidance, playPcm, Recorder, type MicErrorReason } from '@/lib/audio'

export type TakePhase = 'idle' | 'starting' | 'recording' | 'analyzing'

export interface Take {
  result: PronunciationResult
  samples: Float32Array
}

const platformOf = (p: string): string =>
  /mac/i.test(p) ? 'darwin' : /win/i.test(p) ? 'win32' : 'linux'

/**
 * Record one line, then analyze it against `text`. Leaving the screen stops the microphone and
 * cancels the analysis. `onTake` fires once per finished analysis.
 */
export function useTake(
  text: string,
  onTake: (take: Take) => void,
  onModelMissing: () => void,
  /** `soundScores`: see `AnalyzeRequest.soundScores`. `language`: what the line is in. */
  { soundScores, language = 'en' }: { soundScores?: boolean; language?: 'en' | 'zh' } = {},
): {
  phase: TakePhase
  seconds: number
  level: number
  mic: { reason: MicErrorReason; message: string } | null
  failed: boolean
  /** The latest recording of this line, analyzed or not. */
  samples: Float32Array | null
  start: () => Promise<void>
  stop: () => Promise<void>
  /** Analyzes the kept recording again, after a failure or a model download. */
  retry: () => void
  replay: (samples: Float32Array) => void
  silence: () => void
} {
  const { t } = useTranslation()
  const [phase, setPhase] = useState<TakePhase>('idle')
  const [seconds, setSeconds] = useState(0)
  const [level, setLevel] = useState(0)
  const [mic, setMic] = useState<{ reason: MicErrorReason; message: string } | null>(null)
  const [failed, setFailed] = useState(false)
  const [latest, setLatest] = useState<Float32Array | null>(null)
  const recorder = useRef<Recorder | null>(null)
  const request = useRef<string | null>(null)
  const pending = useRef<Float32Array | null>(null)
  const playing = useRef<{ stop: () => void } | null>(null)
  const levelRef = useRef(0)
  const mounted = useRef(true)
  const callbacks = useRef({ onTake, onModelMissing })
  callbacks.current = { onTake, onModelMissing }

  const silence = useCallback(() => playing.current?.stop(), [])

  const cancel = useCallback(() => {
    const active = recorder.current
    recorder.current = null
    void active?.stop().catch(() => undefined)
    if (request.current) void window.engclaw.inference.cancel({ requestId: request.current })
    request.current = null
    playing.current?.stop()
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      cancel()
    }
  }, [cancel])

  // A new line starts clean.
  useEffect(() => {
    cancel()
    pending.current = null
    setLatest(null)
    setPhase('idle')
    setFailed(false)
  }, [text, cancel])

  useEffect(() => {
    if (phase !== 'recording') return
    const id = setInterval(() => setLevel(Math.min(1, levelRef.current * 8)), 80)
    return () => clearInterval(id)
  }, [phase])

  const analyze = useCallback(
    async (samples: Float32Array) => {
      const id = crypto.randomUUID()
      request.current = id
      pending.current = samples
      setPhase('analyzing')
      setFailed(false)
      try {
        const res = await window.engclaw.inference.analyze({
          requestId: id,
          audio: samples,
          text,
          language,
          soundScores,
        })
        if (request.current !== id) return
        request.current = null
        setPhase('idle')
        if (res.ok) {
          pending.current = null
          callbacks.current.onTake({ result: res.value, samples })
        } else if (res.code === 'MODEL_MISSING') callbacks.current.onModelMissing()
        else if (res.code !== 'CANCELLED') setFailed(true)
      } catch {
        if (request.current !== id) return
        request.current = null
        setPhase('idle')
        setFailed(true)
      }
    },
    [text, soundScores, language],
  )

  const stop = useCallback(async () => {
    const active = recorder.current
    if (!active) return
    recorder.current = null
    const { samples } = await active.stop()
    if (!mounted.current) return
    setLatest(samples)
    void analyze(samples)
  }, [analyze])
  const stopRef = useRef(stop)
  stopRef.current = stop

  const start = useCallback(async () => {
    if (recorder.current || request.current) return
    playing.current?.stop()
    setMic(null)
    setFailed(false)
    setSeconds(0)
    setPhase('starting')
    levelRef.current = 0
    let next: Recorder | null = null
    try {
      const { silenceAutoStop } = await window.engclaw.app.getSettings()
      if (!mounted.current) return
      next = new Recorder({
        silenceAutoStop,
        onTick: setSeconds,
        onLevel: (rms) => (levelRef.current = rms),
        onAutoStop: () => void stopRef.current(),
      })
      recorder.current = next
      await next.start()
      if (recorder.current !== next) return void next.stop().catch(() => undefined)
      setPhase('recording')
    } catch (err) {
      if (next && recorder.current !== next) return
      recorder.current = null
      if (!mounted.current) return
      const reason = classifyMicError(err)
      setMic({ reason, message: t(micGuidance(reason, platformOf(window.navigator.platform))) })
      setPhase('idle')
    }
  }, [t])

  const retry = useCallback(() => {
    if (pending.current) void analyze(pending.current)
    else setFailed(false)
  }, [analyze])

  const replay = useCallback((samples: Float32Array) => {
    if (playing.current) return playing.current.stop()
    const handle = playPcm(samples, 16000)
    playing.current = handle
    void handle.done.finally(() => {
      if (playing.current === handle) playing.current = null
    })
  }, [])

  return {
    phase,
    seconds,
    level,
    mic,
    failed,
    samples: latest,
    start,
    stop,
    retry,
    replay,
    silence,
  }
}
