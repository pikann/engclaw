import { app, BrowserWindow, net } from 'electron'
import { join } from 'node:path'
import { IPC } from '@engclaw/ipc-contract'
import { handle } from '../ipc'
import type { EngclawAccountService } from '../engclaw/service'
import type { Store } from '../store'
import { SyncClient } from './client'
import { SyncEngine } from './engine'
import { RecordingSync } from './recordings'

/** How often the engine looks for changes on this computer, and for changes made on others. */
const CHECK_MS = 30_000
const PULL_EVERY = 10

/**
 * Cloud sync in the main process (ENGC-287). The engine runs only while this computer has joined an account
 * (`sync.state().tracking`), so a signed-out profile never touches the network. It starts with the app when it has
 * joined, stops when the session ends, and answers `sync:*` with status only.
 */
export function registerSync(store: Store, account: EngclawAccountService): SyncEngine {
  const client = new SyncClient({
    apiBase: () => account.cloudApi()?.apiBase ?? null,
    fetch: (url, init) => net.fetch(url, init),
    token: async () => account.cloudApi()?.token() ?? null,
    renew: async () => account.cloudApi()?.renew() ?? null,
  })
  const recordings = new RecordingSync({
    db: store.db,
    sync: store.sync,
    client,
    audioDir: join(app.getPath('userData'), 'audio'),
    enabled: () => store.settings.get().syncRecordings,
  })
  const engine = new SyncEngine({
    db: store.db,
    sync: store.sync,
    client,
    recordings,
    onStatus: (status) => {
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC.syncChanged, status)
    },
  })
  // The session ended (sign-out, delete-all, a refused refresh token): stop, and forget what belonged to it.
  account.onSessionEnd(() => {
    engine.stop()
    store.sync.stopTracking()
  })
  if (store.sync.state().tracking) engine.start()
  // Changes are written by database triggers, so look for them now and then; a pull is due less often.
  let ticks = 0
  setInterval(() => {
    if (++ticks % PULL_EVERY === 0 || store.sync.pendingCount() > 0) engine.changed()
  }, CHECK_MS).unref()
  handle(IPC.syncStatus, () => engine.status())
  handle(IPC.syncNow, () => engine.syncNow())
  handle(IPC.syncInspect, async () => {
    if (!account.accountId()) return { ok: false as const, error: 'NOT_SIGNED_IN' as const }
    const res = await engine.inspect()
    return 'cloud' in res
      ? { ok: true as const, cloud: res.cloud, local: res.local }
      : { ok: false as const, error: res.code }
  })
  handle(IPC.syncJoin, async () => {
    const id = account.accountId()
    if (!id) return { ok: false as const, error: 'NOT_SIGNED_IN' as const, status: engine.status() }
    const failure = await engine.join(id, () =>
      store.db
        .backup(join(app.getPath('userData'), `engclaw.db.backup-${Date.now()}`))
        .then(() => undefined),
    )
    return failure
      ? { ok: false as const, error: failure.code, status: engine.status() }
      : { ok: true as const, status: engine.status() }
  })
  return engine
}
