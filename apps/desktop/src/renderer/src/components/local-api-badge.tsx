import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LocalApiActivity } from '@engclaw/ipc-contract'
import { Plug, Mic, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

/** Says when another app is connected through the Local API, and when it uses the microphone or speech AI. */
export function LocalApiBadge() {
  const { t } = useTranslation()
  const [activity, setActivity] = useState<LocalApiActivity | null>(null)
  useEffect(() => {
    // Absent where the preload is stubbed (component tests and the gallery).
    const localApi = window.engclaw?.localApi
    if (!localApi) return
    const stop = localApi.onActivity(setActivity)
    void localApi.activity().then((now) => setActivity((seen) => seen ?? now))
    return stop
  }, [])
  if (!activity || !(activity.connected || activity.mic || activity.ai)) return null
  const [Icon, key] = activity.mic
    ? ([Mic, 'mic'] as const)
    : activity.ai
      ? ([Sparkles, 'ai'] as const)
      : ([Plug, 'connected'] as const)
  return (
    <Badge role="status" variant={activity.mic ? 'default' : 'secondary'} className="gap-1.5">
      <Icon aria-hidden className="size-3.5" />
      {t(`screens.shell.localApi.${key}`)}
    </Badge>
  )
}
