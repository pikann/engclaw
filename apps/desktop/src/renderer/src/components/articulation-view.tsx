import { useEffect, useRef, useState } from 'react'
import { Mouth } from '@/components/mouth'
import { Tongue } from '@/components/tongue'
import { REST_POSE, type ArticulationFrame } from '@/lib/articulation'
import { usePrefersReducedMotion } from '@/lib/motion'
import { movement } from '@/lib/mouth-sync'
import { REST } from '@/lib/viseme'

const RESTING: ArticulationFrame = { phone: '', viseme: REST, pose: REST_POSE, ms: 0 }

/**
 * Front-view mouth and side-view tongue, side by side and driven by one timeline so they always
 * show the same sound. `phones` animate in sequence each time `playId` changes, stretched to
 * `durationMs` when given (to match a spoken word) and starting after `delayMs`; a change of
 * `stopId` ends it early. It ends on the rest pose, or on `holdPhones` when given. With reduced
 * motion a still picture is shown instead.
 */
export function ArticulationView({
  phones,
  playId,
  delayMs,
  durationMs,
  stopId = 0,
  showProfile = false,
  holdPhones,
}: {
  phones: readonly string[]
  playId: number
  delayMs?: number
  durationMs?: number
  stopId?: number
  showProfile?: boolean
  holdPhones?: readonly string[]
}) {
  const reduced = usePrefersReducedMotion()
  const key = phones.join(' ')
  const [frame, setFrame] = useState<ArticulationFrame>(RESTING)
  const timers = useRef<number[]>([])
  const clear = (): void => {
    timers.current.forEach(window.clearTimeout)
    timers.current = []
  }

  const holdKey = holdPhones?.join(' ')
  const options = { playId, delayMs, durationMs, holdPhones }

  useEffect(() => {
    clear()
    if (!phones.length) return setFrame(RESTING)
    const frames = movement(phones, options)
    if (reduced) {
      const still = holdPhones ? frames.at(-1) : frames.find((f) => f.phone)
      return setFrame(still ?? RESTING)
    }
    let at = 0
    for (const f of frames) {
      timers.current.push(window.setTimeout(() => setFrame(f), at))
      at += f.ms
    }
    return clear
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the keys stand in for the arrays
  }, [key, holdKey, playId, reduced, delayMs, durationMs])

  useEffect(() => {
    if (!stopId) return
    clear()
    setFrame(holdPhones ? movement(holdPhones, { playId: 0, holdPhones }).at(-1)! : RESTING)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new stop ends the movement
  }, [stopId])

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="articulation">
      <Mouth viseme={frame.viseme} />
      <Tongue pose={frame.pose} phone={frame.phone} showProfile={showProfile} />
    </div>
  )
}
