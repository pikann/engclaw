import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GameActivity } from '@engclaw/ipc-contract'
import { Gamepad2, Mic, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

/** Says when Engclaw World is connected, and when it uses the microphone or the speech AI. */
export function GameActivityBadge() {
  const { t } = useTranslation()
  const [activity, setActivity] = useState<GameActivity | null>(null)
  useEffect(() => {
    // Absent where the preload is stubbed (component tests and the gallery).
    const game = window.engclaw?.game3d
    if (!game) return
    const stop = game.onActivity(setActivity)
    void game.activity().then((now) => setActivity((seen) => seen ?? now))
    return stop
  }, [])
  if (!activity || !(activity.connected || activity.mic || activity.ai)) return null
  const [Icon, key] = activity.mic
    ? ([Mic, 'mic'] as const)
    : activity.ai
      ? ([Sparkles, 'ai'] as const)
      : ([Gamepad2, 'connected'] as const)
  return (
    <Badge role="status" variant={activity.mic ? 'default' : 'secondary'} className="gap-1.5">
      <Icon aria-hidden className="size-3.5" />
      {t(`screens.shell.worldGame.${key}`)}
    </Badge>
  )
}
