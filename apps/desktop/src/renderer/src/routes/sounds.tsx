import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  nextSound,
  previousSound,
  SOUND_LANDS,
  soundById,
  soundState,
  SOUNDS,
  type Sound,
  type SoundLandId,
} from '@engclaw/game'
import type { SoundProgressEntry } from '@engclaw/ipc-contract'
import { HearReference } from '@/components/hear-reference'
import { useSoundTip, useWorldName } from '@/components/sounds/sound-text'
import { Button } from '@/components/ui/button'
import { ClickableText } from '@/components/ui/clickable-text'
import { MAP_NODE_CLASS, ProgressSummary, StarRating } from '@/components/ui/game'
import { clampStars, MAX_STARS } from '@/lib/game'
import { NODE } from '@/lib/game-map'
import { LAST_SOUND_KEY, trailLayout, trailPath } from '@/lib/ipa-learning'
import { cn } from '@/lib/utils'

type Progress = ReadonlyMap<string, SoundProgressEntry>

/** One world's stretch of road, drawn like the pronunciation game's map. */
function WorldRoad({
  land,
  sounds,
  progress,
  selected,
  focusable,
  onSelect,
  onKey,
}: {
  land: SoundLandId
  sounds: readonly Sound[]
  progress: Progress
  selected: string | null
  /** The one node of the map that is reached with Tab; arrows move from there. */
  focusable: string
  onSelect: (id: string) => void
  onKey: (e: React.KeyboardEvent, id: string) => void
}) {
  const { t } = useTranslation()
  const worldName = useWorldName()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = (): void => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const passed = new Set(progress.keys())
  const trail = trailLayout(sounds.length, width || 640)
  const done = sounds.filter((s) => passed.has(s.id)).length

  return (
    <section aria-labelledby={`world-${land}`} data-testid={`sound-land-${land}`}>
      <div className="px-6 pt-5">
        <h3 id={`world-${land}`} className="text-sm font-semibold">
          {worldName(land)}
          <span
            className="text-muted-foreground ms-2 font-normal"
            data-testid={`sound-land-${land}-count`}
          >
            {t('screens.game.worldPassed', { passed: done, total: sounds.length })}
          </span>
        </h3>
        <p className="text-muted-foreground text-sm">{t(`ipaLearning.land.${land}.about`)}</p>
      </div>
      <div ref={box} className="relative mt-3" style={{ height: trail.height }}>
        <svg aria-hidden="true" className="absolute inset-0 size-full">
          <path
            d={trailPath(trail.nodes)}
            fill="none"
            className="stroke-muted"
            strokeWidth={26}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={trailPath(trail.nodes, Math.min(sounds.length, done + 1))}
            fill="none"
            className="stroke-success-soft"
            strokeWidth={26}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <ol>
          {sounds.map((sound, i) => {
            const { x, y } = trail.nodes[i]!
            const state = soundState(sound.id, passed)
            const stars = clampStars(progress.get(sound.id)?.stars ?? 0)
            return (
              <li
                key={sound.id}
                className="absolute flex w-24 -translate-x-1/2 flex-col items-center"
                style={{ left: x, top: y - NODE / 2 }}
              >
                <button
                  type="button"
                  id={`sound-stone-${sound.id}`}
                  data-testid={`sound-stone-${sound.id}`}
                  data-state={state}
                  aria-label={t(`ipaLearning.node.${state}`, {
                    sound: sound.ipa,
                    word: sound.example,
                    count: stars,
                    max: MAX_STARS,
                  })}
                  aria-disabled={state === 'locked' || undefined}
                  aria-current={selected === sound.id || undefined}
                  tabIndex={focusable === sound.id ? 0 : -1}
                  onClick={() => onSelect(sound.id)}
                  onKeyDown={(e) => onKey(e, sound.id)}
                  className={cn(
                    'focus-visible:ring-ring flex shrink-0 items-center justify-center rounded-full border-4 text-xl font-semibold focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
                    MAP_NODE_CLASS[state],
                    selected === sound.id && 'ring-ring ring-2 ring-offset-2',
                  )}
                  style={{ width: NODE, height: NODE }}
                >
                  <span aria-hidden="true" lang="en-fonipa">
                    {sound.ipa}
                  </span>
                </button>
                <span
                  aria-hidden="true"
                  lang="en"
                  className={cn(
                    'mt-1.5 text-xs leading-tight font-medium',
                    state === 'locked' && 'text-muted-foreground',
                  )}
                >
                  {sound.example}
                </span>
                {state !== 'locked' && (
                  <span aria-hidden="true" className="text-star-stroke text-xs tracking-widest">
                    {'★'.repeat(stars)}
                    <span className="text-star-empty">{'★'.repeat(MAX_STARS - stars)}</span>
                  </span>
                )}
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}

/** The selected sound: how it is made, the best result and the way into its chapter. */
function Preview({ sound, progress }: { sound: Sound; progress: Progress }) {
  const { t } = useTranslation()
  const worldName = useWorldName()
  const tip = useSoundTip(sound)
  const state = soundState(sound.id, new Set(progress.keys()))
  const entry = progress.get(sound.id)
  return (
    <div className="space-y-4 p-6" data-testid="sound-preview" aria-live="polite">
      <div className="space-y-1">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {worldName(sound.land)}
        </p>
        <p className="text-3xl font-semibold" lang="en-fonipa">
          /{sound.ipa}/
        </p>
        <p className="text-muted-foreground">
          {t('ipaLearning.asIn')} <span lang="en">{sound.example}</span>
        </p>
      </div>
      {state === 'locked' ? (
        <p className="text-muted-foreground text-sm">
          {t('ipaLearning.passFirst', { sound: previousSound(sound.id)?.ipa })}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">{t('screens.game.best')}</dt>
            <dd>{entry ? <StarRating stars={entry.stars} size="sm" /> : '—'}</dd>
            <dt className="text-muted-foreground">{t('screens.game.attempts')}</dt>
            <dd className="tabular-nums">{entry?.attempts ?? 0}</dd>
          </dl>
          <HearReference
            key={sound.id}
            text={sound.ipa}
            ipa
            label={t('englishGuide.hearSound', { sound: sound.ipa })}
            alternate={{
              text: sound.example,
              label: t('englishGuide.hearWord', { word: sound.example }),
            }}
          />
          <p className="text-sm" lang={tip.language}>
            {tip.text}
          </p>
          <div className="space-y-2">
            <Button asChild data-testid="sound-preview-play">
              <Link to={`/sounds/${sound.id}`}>
                <Play />
                {t(state === 'passed' ? 'screens.game.replay' : 'screens.game.play')}
              </Link>
            </Button>
            {state === 'passed' && (
              <p className="text-muted-foreground text-xs">{t('screens.game.bestKept')}</p>
            )}
          </div>
          <div className="space-y-1">
            <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              {t('ipaLearning.words')}
            </h3>
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
              {sound.words.map((word) => (
                <li key={word}>
                  <ClickableText text={word} />
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}

export function IpaLearningPage() {
  const { t } = useTranslation()
  const [entries, setEntries] = useState<SoundProgressEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const last = useRef(window.localStorage.getItem(LAST_SOUND_KEY))
  const focusAfter = useRef(false)

  useEffect(() => {
    let live = true
    window.engclaw.sounds.progress().then(
      (r) => live && setEntries(r.progress),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [])

  const progress = useMemo(
    () => new Map((entries ?? []).filter((e) => soundById(e.sound)).map((e) => [e.sound, e])),
    [entries],
  )
  const passed = new Set(progress.keys())
  // Carry on from the sound played last: itself if unfinished, else the next one after it.
  const resume = last.current ? soundById(last.current) : null
  const suggested =
    resume && soundState(resume.id, passed) === 'current' ? resume : nextSound(passed, resume?.id)
  const selected = soundById(picked ?? '') ?? suggested ?? resume ?? SOUNDS[0]!

  const show = (id: string): void => {
    document.getElementById(`sound-stone-${id}`)?.scrollIntoView({ block: 'nearest' })
  }
  const ready = entries !== null
  useEffect(() => {
    if (ready && resume) show(selected.id)
    // Only once, when the map first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])
  useEffect(() => {
    if (!focusAfter.current) return
    focusAfter.current = false
    document.getElementById(`sound-stone-${selected.id}`)?.focus()
  })

  const move = (e: React.KeyboardEvent, id: string): void => {
    const i = SOUNDS.findIndex((s) => s.id === id)
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? i + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? SOUNDS.length - 1
              : null
    if (next === null) return
    e.preventDefault()
    focusAfter.current = true
    setPicked(SOUNDS[Math.max(0, Math.min(SOUNDS.length - 1, next))]!.id)
  }

  if (failed)
    return (
      <p role="alert" className="p-6">
        {t('ipaLearning.loadFailed')}
      </p>
    )
  if (!ready)
    return (
      <p role="status" className="p-6">
        {t('ipaLearning.loading')}
      </p>
    )

  const stars = [...progress.values()].reduce((n, e) => n + e.stars, 0)

  return (
    <section className="flex h-full flex-col" data-testid="ipa-learning">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b px-6 py-3">
        <h2 className="min-w-0 flex-1 text-lg font-semibold">{t('screens.shell.sounds')}</h2>
        <span className="text-muted-foreground text-sm tabular-nums" data-testid="sound-stats">
          {t('screens.game.stats', { stars, passed: progress.size })}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={!suggested}
          data-testid="sound-continue"
          onClick={() => {
            if (!suggested) return
            setPicked(suggested.id)
            show(suggested.id)
          }}
        >
          <Play />
          {suggested
            ? t('ipaLearning.continue', { sound: suggested.ipa })
            : t('screens.game.finishedBanner')}
        </Button>
      </header>
      {/* Side by side even at the minimum window, so the map never shrinks to a strip. */}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_280px] grid-rows-[minmax(0,1fr)] divide-x lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-h-0 flex-col">
          <div className="shrink-0 border-b px-6 py-3">
            <ProgressSummary
              earned={stars}
              total={SOUNDS.length * MAX_STARS}
              passed={progress.size}
              chapters={SOUNDS.length}
            />
          </div>
          <div
            className="min-h-0 flex-1 overflow-auto pb-4"
            role="group"
            tabIndex={0}
            aria-label={t('ipaLearning.mapLabel')}
          >
            {SOUND_LANDS.map((land) => (
              <WorldRoad
                key={land.id}
                land={land.id}
                sounds={land.sounds}
                progress={progress}
                selected={selected.id}
                focusable={selected.id}
                onSelect={setPicked}
                onKey={move}
              />
            ))}
          </div>
        </div>
        <aside aria-label={t('screens.game.preview')} className="overflow-auto">
          <Preview sound={selected} progress={progress} />
        </aside>
      </div>
    </section>
  )
}
