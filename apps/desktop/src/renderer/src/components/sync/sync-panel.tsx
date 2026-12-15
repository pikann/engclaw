import { useCallback, useEffect, useState } from 'react'
import type {
  AppSettings,
  SyncRecordingsInfo,
  SyncStatus,
  SyncUsageResult,
} from '@engclaw/ipc-contract'
import { SyncView } from './sync-view'

/** Settings → Account → Sync, for a signed-in account: reads the engine's status and acts on the person's choices. */
export function SyncPanel() {
  const api = window.engclaw.sync
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [usage, setUsage] = useState<SyncUsageResult | null>(null)
  const [recordings, setRecordings] = useState<SyncRecordingsInfo | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const reload = useCallback(async () => {
    const s = await api.status()
    setStatus(s)
    setNow(Date.now())
    if (s.state !== 'off') {
      void api.usage().then(setUsage)
      void api.recordings().then(setRecordings)
    }
  }, [api])

  useEffect(() => {
    void reload()
    void window.engclaw.app.getSettings().then(setSettings)
    return api.onChanged((s) => {
      setStatus(s)
      setNow(Date.now())
    })
  }, [api, reload])

  if (!status) return null
  return (
    <>
      <SyncView
        status={status}
        usage={usage}
        recordings={recordings}
        recordingsOn={settings?.syncRecordings ?? false}
        enabled={settings?.syncEnabled ?? true}
        busy={busy}
        now={now}
        onSyncNow={() => {
          setBusy(true)
          void api
            .syncNow()
            .then((s) => {
              setStatus(s)
              return reload()
            })
            .finally(() => setBusy(false))
        }}
        onEnabled={(on) => {
          setSettings((s) => (s ? { ...s, syncEnabled: on } : s))
          void window.engclaw.app
            .updateSettings({ syncEnabled: on })
            .then(setSettings)
            .then(reload)
        }}
        onRecordings={(on) => {
          setSettings((s) => (s ? { ...s, syncRecordings: on } : s))
          void window.engclaw.app.updateSettings({ syncRecordings: on }).then(setSettings)
          if (on) void api.syncNow()
        }}
      />
    </>
  )
}
