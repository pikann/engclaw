import { useEffect, useState } from 'react'
import { ChevronDown, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ArticulationView } from '@/components/articulation-view'
import { HearReference } from '@/components/hear-reference'
import { SoundButtons } from '@/components/sound-buttons'
import { Button } from '@/components/ui/button'
import { lineSounds, voicedSpan, type WordSounds } from '@/lib/mouth-sync'
import type { MouthPlayback } from '@/lib/use-mouth-playback'
import { cn } from '@/lib/utils'

const KEY = 'practice.showMouth'

interface Cue {
  playId: number
  stopId: number
  delayMs?: number
  durationMs?: number
}

/**
 * "Mouth & tongue" for a line to be said, folded away until asked for (the choice is remembered).
 * It moves with the line's "Hear it", and one word or one sound can be picked to look at alone.
 * Key it by `text`.
 */
export function MouthPanel({
  text,
  playback,
  disabled = false,
}: {
  text: string
  /** What the line's own "Hear it" is doing, from `useMouthPlayback`. */
  playback: MouthPlayback
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) === '1')
  const toggle = (): void => {
    localStorage.setItem(KEY, open ? '0' : '1')
    setOpen(!open)
  }
  return (
    <div className="space-y-3">
      <Button
        variant="ghost"
        size="sm"
        className="-ms-2"
        aria-expanded={open}
        data-testid="mouth-toggle"
        onClick={toggle}
      >
        <ChevronDown className={cn('transition-transform', !open && '-rotate-90')} />
        {t('dict.articulation')}
      </Button>
      {open && <Content text={text} playback={playback} disabled={disabled} />}
    </div>
  )
}

function Content({
  text,
  playback,
  disabled,
}: {
  text: string
  playback: MouthPlayback
  disabled: boolean
}) {
  const { t } = useTranslation()
  const [words, setWords] = useState<WordSounds[] | 'failed' | null>(null)
  const [word, setWord] = useState<number | null>(null)
  const [sound, setSound] = useState<number | null>(null)
  const [cue, setCue] = useState<Cue>({ playId: 0, stopId: 0 })
  /** A new movement, on its own or placed on a clip. */
  const move = (span?: ReturnType<typeof voicedSpan>): void =>
    setCue((c) => ({ playId: c.playId + 1, stopId: c.stopId, ...span }))
  const stop = (): void => setCue((c) => ({ ...c, stopId: c.stopId + 1 }))

  useEffect(() => {
    let live = true
    void lineSounds(text).then(
      (w) => live && setWords(w),
      () => live && setWords('failed'),
    )
    return () => {
      live = false
    }
  }, [text])

  // Only what happens while the panel is open: an earlier clip is over by now.
  const [seen] = useState(playback)
  useEffect(() => {
    if (playback.playId === seen.playId || !playback.clip) return
    setWord(null)
    setSound(null)
    move(voicedSpan(playback.clip))
  }, [playback.playId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (playback.stopId !== seen.stopId) stop()
  }, [playback.stopId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (words === 'failed')
    return <p className="text-muted-foreground text-sm">{t('englishGuide.unavailable')}</p>
  if (!words)
    return (
      <p role="status" className="text-muted-foreground text-sm">
        {t('englishGuide.loading')}
      </p>
    )
  const many = words.length > 1
  const picked = many ? (word === null ? null : words[word]) : words[0]
  const shown = picked ? picked.sounds : words.flatMap((w) => w.sounds)
  return (
    <div className="space-y-3" data-testid="mouth-panel">
      <div className="flex flex-wrap items-center gap-3">
        <ArticulationView
          phones={sound === null ? shown : shown.slice(sound, sound + 1)}
          {...cue}
        />
        <Button size="sm" variant="outline" data-testid="mouth-replay" onClick={() => move()}>
          <RotateCcw />
          {t('mandarinGuide.replayMotion')}
        </Button>
      </div>
      {many && (
        <div className="flex flex-wrap gap-1" lang="en">
          {words.map((w, i) => (
            <Button
              key={i}
              size="xs"
              variant={word === i ? 'secondary' : 'ghost'}
              aria-pressed={word === i}
              data-testid="mouth-word"
              onClick={() => {
                setWord(word === i ? null : i)
                setSound(null)
                move()
              }}
            >
              {w.word}
            </Button>
          ))}
        </div>
      )}
      {picked && (
        <div className="flex flex-wrap items-center gap-3">
          <p lang="en-fonipa" className="font-mono text-lg">
            <SoundButtons
              sounds={picked.sounds}
              selected={sound}
              onPick={(i) => {
                setSound(i)
                move()
              }}
            />
          </p>
          {many && (
            <HearReference
              key={picked.word}
              text={picked.word}
              variant="ghost"
              label={t('englishGuide.hearWord', { word: picked.word })}
              testId="mouth-hear-word"
              disabled={disabled}
              onPlaybackStart={(clip) => {
                setSound(null)
                move(voicedSpan(clip))
              }}
              onPlaybackStop={stop}
            />
          )}
        </div>
      )}
    </div>
  )
}
