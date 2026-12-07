import { useLearningLanguage } from '@/lib/learning-language'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Square, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DownloadModelsButton, useModelDownload } from '@/components/download-models'
import { usePracticeVoice } from '@/lib/practice-voice'
import { playPcm, playSlowPcm } from '@/lib/audio'
import type { Playback } from '@/lib/mouth-sync'

type State = 'idle' | 'loading' | 'playing'
type SampleId = 'hear-reference' | 'hear-reference-alternate' | 'hear-reference-segmented'

interface Sample {
  text: string
  label?: string
  pinyin?: boolean
  ipa?: boolean
  ipaExample?: string
}

/** "Hear the reference": plays the Kokoro reference voice for `text` (cached after the first time). */
export function HearReference({
  text,
  variant = 'outline',
  pinyin = false,
  ipa = false,
  ipaExample,
  disabled = false,
  label,
  alternate,
  segmented,
  speedControls = false,
  defaultRate = speedControls ? 0.75 : 1,
  onPlaybackStart,
  onPlaybackStop,
  testId,
  iconOnly = false,
}: Sample & {
  variant?: 'outline' | 'ghost'
  /** A small round icon button, its label kept for screen readers and the tooltip. */
  iconOnly?: boolean
  disabled?: boolean
  alternate?: Sample
  segmented?: Sample
  speedControls?: boolean
  defaultRate?: 0.75 | 1
  onPlaybackStart?: (playback: Playback) => void
  /** The clip was cut short; not called when it plays to its end. */
  onPlaybackStop?: () => void
  testId?: string
}) {
  const language = useLearningLanguage()
  const { t } = useTranslation()
  const voice = usePracticeVoice()
  const [state, setState] = useState<State>('idle')
  const [rate, setRate] = useState<number>(defaultRate)
  const [active, setActive] = useState<SampleId>('hear-reference')
  const [pinyinFallback, setPinyinFallback] = useState(false)
  const [error, setError] = useState<'modelMissing' | 'failed' | null>(null)
  const playing = useRef<{ stop: () => void } | null>(null)

  const lastSample = useRef<{ id: SampleId; text: string; pinyin: boolean } | null>(null)
  const token = useRef(0)
  const stopped = useRef(onPlaybackStop)
  stopped.current = onPlaybackStop
  const halt = useCallback(() => {
    token.current++
    if (playing.current) {
      playing.current.stop()
      stopped.current?.()
    }
    playing.current = null
  }, [])
  const reset = useCallback(() => {
    halt()
    lastSample.current = null
    setState('idle')
    setError(null)
    setPinyinFallback(false)
  }, [halt])

  useEffect(() => {
    reset()
    return halt
  }, [language, voice, disabled, rate, ipa, ipaExample, halt, reset])

  const alternateText = alternate?.text
  const alternatePinyin = alternate?.pinyin
  const segmentedText = segmented?.text
  const segmentedPinyin = segmented?.pinyin
  useEffect(() => {
    const previous = lastSample.current
    if (!previous) return
    const inputs = {
      'hear-reference': [text, pinyin],
      'hear-reference-alternate': [alternateText, alternatePinyin],
      'hear-reference-segmented': [segmentedText, segmentedPinyin],
    } as const
    const [currentText, currentPinyin] = inputs[previous.id]
    if (previous.text !== currentText || previous.pinyin !== !!currentPinyin) reset()
  }, [text, pinyin, alternateText, alternatePinyin, segmentedText, segmentedPinyin, reset])

  const onClick = async (sample: Sample, id: SampleId): Promise<void> => {
    if (state === 'playing' && id === active) {
      stopped.current?.()
      return playing.current?.stop()
    }
    halt()
    const mine = token.current
    lastSample.current = { id, text: sample.text, pinyin: !!sample.pinyin }
    setActive(id)
    setError(null)
    setPinyinFallback(false)
    setState('loading')
    try {
      const res = await window.engclaw.tts.speak({
        text: sample.text,
        language,
        ...(sample.pinyin ? { pinyin: true } : {}),
        ...(sample.ipa ? { ipa: true } : {}),
        ...(sample.ipaExample ? { ipaExample: sample.ipaExample } : {}),
        ...(id === 'hear-reference-segmented' ? { segmented: true } : {}),
      })
      if (mine !== token.current) return
      if (!res.ok) {
        setError(res.code === 'MODEL_MISSING' ? 'modelMissing' : 'failed')
        return setState('idle')
      }
      setPinyinFallback(res.pinyinFallback === true)
      const handle =
        rate === 1
          ? playPcm(res.samples, res.sampleRate)
          : playSlowPcm(res.samples, res.sampleRate, rate)
      playing.current = handle
      setState('playing')
      onPlaybackStart?.({
        text: sample.text,
        ipa: sample.ipa,
        samples: res.samples,
        sampleRate: res.sampleRate,
        rate,
      })
      await handle.done
    } catch {
      if (mine === token.current) setError('failed')
    } finally {
      if (mine === token.current) {
        playing.current = null
        setState('idle')
      }
    }
  }

  const main = { text, pinyin, ipa, ipaExample, label }
  const download = useModelDownload(() => void onClick(main, 'hear-reference'))
  const samples: { sample: Sample; id: SampleId }[] = [
    { sample: main, id: 'hear-reference' },
    ...(alternate ? [{ sample: alternate, id: 'hear-reference-alternate' as const }] : []),
    ...(segmented ? [{ sample: segmented, id: 'hear-reference-segmented' as const }] : []),
  ]

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {samples.map(({ sample, id }) => {
          const status = id === active ? state : 'idle'
          const text =
            status === 'loading'
              ? t('reference.loading')
              : status === 'playing'
                ? t('reference.playing')
                : (sample.label ?? t('reference.hear'))
          return (
            <Button
              key={id}
              variant={variant}
              size={iconOnly ? 'icon-sm' : 'sm'}
              data-testid={id === 'hear-reference' ? (testId ?? id) : id}
              data-playback={status}
              disabled={disabled || state === 'loading' || !sample.text.trim()}
              onClick={() => void onClick(sample, id)}
              {...(iconOnly ? { 'aria-label': text, title: text, className: 'rounded-full' } : {})}
            >
              {iconOnly && status === 'loading' ? (
                <Loader2 className="animate-spin" />
              ) : iconOnly && status === 'playing' ? (
                <Square className="fill-current" />
              ) : (
                <Volume2 />
              )}
              {!iconOnly && text}
            </Button>
          )
        })}
      </div>
      {speedControls && (
        <div role="group" aria-label={t('ds.player.speed')} className="flex flex-wrap gap-1">
          {([0.75, 1] as const).map((option) => (
            <Button
              key={option}
              type="button"
              variant={rate === option ? 'secondary' : 'ghost'}
              size="xs"
              disabled={disabled}
              aria-pressed={rate === option}
              onClick={() => setRate(option)}
            >
              {t(option === 1 ? 'reference.normalPlayback' : 'reference.slowPlayback')}
            </Button>
          ))}
        </div>
      )}
      {language === 'zh' && (
        <p className="text-muted-foreground text-xs">
          {t(pinyinFallback ? 'reference.pinyinFallback' : 'learning.chineseVoice')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive" data-testid="hear-reference-error">
          {t(error === 'modelMissing' ? 'reference.modelMissing' : 'reference.failed')}
        </p>
      )}
      {error === 'modelMissing' && (
        <DownloadModelsButton testId="hear-reference-download" onClick={download.open} />
      )}
      {download.dialog}
    </div>
  )
}
