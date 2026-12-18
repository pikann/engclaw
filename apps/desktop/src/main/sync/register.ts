import { app, BrowserWindow, net } from 'electron'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { IPC } from '@engclaw/ipc-contract'
import { handle } from '../ipc'
import type { EngclawAccountService } from '../engclaw/service'
import type { Store } from '../store'
import { SyncClient } from './client'
import { SyncEngine } from './engine'
import { RecordingSync } from './recordings'

/** How often changes on this computer are sent, and (every `PULL_EVERY` checks) changes made on others fetched. */
const CHECK_MS = 5 * 60_000
const PULL_EVERY = 6

/**
 * Cloud sync in the main process (ENGC-287). The engine runs only while this computer has joined an account
 * (`sync.state().tracking`), so a signed-out profile never touches the network. It starts with the app when it has
 * joined, stops when the session ends or the person turns sync off (`syncEnabled`), and answers `sync:*` with
 * status only. While off, changes are still recorded, so turning it on sends them.
 */
export function registerSync(store: Store, account: EngclawAccountService): SyncEngine {
  const client = new SyncClient({
    apiBase: () => account.cloudApi()?.apiBase ?? null,
    fetch: (url, init) => net.fetch(url, init),
    token: async () => account.cloudApi()?.token() ?? null,
    renew: async () => account.cloudApi()?.renew() ?? null,
  })
  const audioDir = join(app.getPath('userData'), 'audio')
  const recordings = new RecordingSync({
    db: store.db,
    sync: store.sync,
    client,
    audioDir,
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
  const enabled = (): boolean => store.settings.get().syncEnabled
  if (store.sync.state().tracking && enabled()) engine.start()
  // Signed in means syncing: joining is automatic (a backup of this computer's data is made first, nothing is
  // replaced). A join that could not finish (offline, busy) is tried again on the next tick.
  let joining: Promise<void> | null = null
  const autoJoin = (): Promise<void> =>
    (joining ??= (async () => {
      if (!enabled()) return
      if ((await account.getIdToken().catch(() => null)) === null) return
      const id = account.accountId()
      if (!id) return
      await engine.join(id, () =>
        store.db
          .backup(join(app.getPath('userData'), `engclaw.db.backup-${Date.now()}`))
          .then(() => undefined),
      )
    })()
      .catch(() => undefined)
      .finally(() => (joining = null)))
  void autoJoin()
  // Turning sync off pauses the engine; turning it on continues from the journal, or joins if not joined yet.
  store.settings.onUpdate((patch, next) => {
    if (patch.syncEnabled === undefined) return
    if (!next.syncEnabled) engine.stop()
    else if (store.sync.state().tracking) engine.start()
    else void autoJoin()
  })
  // Changes are written by database triggers, so look for them now and then; a pull is due less often.
  let ticks = 0
  setInterval(() => {
    const state = store.sync.state()
    if (!enabled()) return
    if (!state.tracking) void autoJoin()
    if (++ticks % PULL_EVERY === 0) engine.refresh()
    else if (store.sync.pendingCount() > 0) engine.changed()
  }, CHECK_MS).unref()
  handle(IPC.syncStatus, () => engine.status())
  handle(IPC.syncNow, () => engine.syncNow())
  handle(IPC.syncUsage, async () => {
    const res = await engine.usage()
    return 'items' in res
      ? {
          ok: true as const,
          items: res.items,
          bytes: res.bytes,
          recordingBytes: res.recordingBytes,
          limits: res.limits,
        }
      : { ok: false as const, error: res.code }
  })
  handle(IPC.syncRecordings, () => {
    const rows = store.db.prepare('SELECT id FROM attempts WHERE has_audio = 1').all() as {
      id: string
    }[]
    let bytes = 0
    for (const { id } of rows) {
      try {
        bytes += statSync(join(audioDir, `${id}.wav`)).size
      } catch {
        // A recording that is gone does not count.
      }
    }
    return { count: rows.length, bytes }
  })
  handle(IPC.syncEraseCloud, async () => {
    const failure = await engine.eraseCloud()
    return failure ? { ok: false as const, error: failure.code } : { ok: true as const }
  })
  // Right after signing in the app asks for the join at once instead of waiting for the next tick.
  handle(IPC.syncJoin, async () => {
    await autoJoin()
    return account.accountId()
      ? { ok: true as const, status: engine.status() }
      : { ok: false as const, error: 'NOT_SIGNED_IN' as const, status: engine.status() }
  })
  return engine
}
