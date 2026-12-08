import { app, dialog } from 'electron'
import electronUpdater from 'electron-updater'
import { t } from './i18n'
import { appendAppLog } from './inference-log'

/** The slice of electron-updater's `AppUpdater` we use, so tests can substitute a fake. */
export interface UpdaterLike {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  on(event: 'update-downloaded', cb: (info: { version: string }) => void): unknown
  on(event: 'error', cb: (err: Error) => void): unknown
  checkForUpdates(): Promise<{
    isUpdateAvailable?: boolean
    updateInfo?: { version: string }
  } | null>
  quitAndInstall(): void
}

export interface UpdateDeps {
  updater: UpdaterLike
  /** Only packaged builds have an update feed (`app-update.yml`). */
  isPackaged: boolean
  isEnabled: () => boolean
  /** Resolves true when the user chose to restart now. */
  confirmRestart: (version: string) => Promise<boolean>
  version: string
  log?: (msg: string) => void
  /**
   * Waits before each retry of a failed launch check. At login the network is often not up
   * yet, so the first attempt can fail for a reason that clears itself within a minute or two.
   */
  retryDelaysMs?: readonly number[]
  sleep?: (ms: number) => Promise<void>
}

/** Retries after a failed launch check: 30 s, 2 min, 5 min, 15 min. */
export const LAUNCH_RETRY_DELAYS_MS = [30_000, 120_000, 300_000, 900_000] as const
/** An app that lives in the tray for days still picks up releases. */
export const PERIODIC_CHECK_MS = 6 * 60 * 60 * 1000

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Versions already downloaded: no further checks are needed, and the prompt shows once each. */
const downloaded = new WeakMap<object, Set<string>>()

export function hasDownloadedUpdate(updater: object): boolean {
  return (downloaded.get(updater)?.size ?? 0) > 0
}

const wired = new WeakSet<object>()

/** Registers the restart prompt and error log once per updater, however many entry points run. */
function ensureHandlers(deps: Pick<UpdateDeps, 'updater' | 'confirmRestart' | 'log'>): void {
  const { updater } = deps
  if (wired.has(updater)) return
  wired.add(updater)
  const seen = new Set<string>()
  downloaded.set(updater, seen)
  updater.on('update-downloaded', (info) => {
    // A later check re-finds the cached download and fires again; ask only once per version.
    if (seen.has(info.version)) return
    seen.add(info.version)
    deps.log?.(`[updater] downloaded ${info.version}`)
    void deps.confirmRestart(info.version).then((restart) => {
      if (restart) updater.quitAndInstall()
    })
  })
  updater.on('error', (err) => deps.log?.(`[updater] ${err.message}`))
}

/**
 * Checks GitHub Releases once on launch (when the user hasn't opted out), downloads in the
 * background, and offers a restart. Updates replace the app only; models live in userData.
 */
export async function checkForUpdatesOnLaunch(deps: UpdateDeps): Promise<boolean> {
  if (!deps.isPackaged || !deps.isEnabled()) return false
  const { updater } = deps
  updater.autoDownload = true
  updater.autoInstallOnAppQuit = true
  // Stable installs stay on `latest`; a prerelease build (1.2.0-beta.1) follows the beta channel.
  updater.allowPrerelease = deps.version.includes('-')
  ensureHandlers(deps)
  const delays = deps.retryDelaysMs ?? LAUNCH_RETRY_DELAYS_MS
  const sleep = deps.sleep ?? defaultSleep
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await updater.checkForUpdates()
      // Log success too, so the log tells "checked, nothing new" apart from "never ran".
      deps.log?.(
        result?.isUpdateAvailable && result.updateInfo
          ? `[updater] update ${result.updateInfo.version} available, downloading`
          : `[updater] up to date (${deps.version})`,
      )
      return true
    } catch (e) {
      deps.log?.(`[updater] check failed (attempt ${attempt + 1}): ${String(e)}`)
    }
    const delay = delays[attempt]
    if (delay === undefined) return true
    await sleep(delay)
    // The user may have switched checks off, or an update may have landed, while we waited.
    if (!deps.isEnabled() || hasDownloadedUpdate(updater)) return true
  }
}

export interface ManualCheckDeps extends Omit<UpdateDeps, 'isEnabled' | 'confirmRestart'> {
  confirmRestart: (version: string) => Promise<boolean>
  /** Shows a simple message box (title, message). */
  notify: (title: string, message: string) => Promise<void>
}

/**
 * Menu-driven check ("Check for Updates…"). Works even when the launch check is switched off,
 * tells the user the outcome either way, and reuses the background download + restart prompt.
 */
export async function checkForUpdatesManually(deps: ManualCheckDeps): Promise<void> {
  const { updater } = deps
  if (!deps.isPackaged) {
    await deps.notify(t('dialog.updateCheckTitle'), t('dialog.updateUnavailable'))
    return
  }
  updater.autoDownload = true
  updater.autoInstallOnAppQuit = true
  updater.allowPrerelease = deps.version.includes('-')
  ensureHandlers(deps)
  try {
    const result = await updater.checkForUpdates()
    if (result?.isUpdateAvailable && result.updateInfo) {
      await deps.notify(
        t('dialog.updateCheckTitle'),
        t('dialog.updateDownloading', { version: result.updateInfo.version }),
      )
    } else {
      await deps.notify(
        t('dialog.updateCheckTitle'),
        t('dialog.upToDate', { version: deps.version }),
      )
    }
  } catch (e) {
    deps.log?.(`[updater] ${String(e)}`)
    await deps.notify(t('dialog.updateCheckTitle'), t('dialog.updateCheckFailed'))
  }
}

const confirmRestart = async (version: string): Promise<boolean> => {
  // After a login start the app runs as a tray-only accessory, so a dialog with no parent
  // window would open behind whatever the user is doing. Bring the app forward first.
  if (process.platform === 'darwin') app.focus({ steal: true })
  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: t('dialog.updateReadyTitle'),
    message: t('dialog.updateReadyMessage', { version }),
    buttons: [t('dialog.restart'), t('dialog.later')],
    defaultId: 0,
    cancelId: 1,
  })
  return response === 0
}

export function checkForUpdatesFromMenu(): Promise<void> {
  return checkForUpdatesManually({
    updater: electronUpdater.autoUpdater,
    isPackaged: app.isPackaged,
    version: app.getVersion(),
    log: updaterLog,
    confirmRestart,
    notify: async (title, message) => {
      await dialog.showMessageBox({ type: 'info', title, message, buttons: [t('dialog.ok')] })
    },
  })
}

/** Writes to the console and to `<logs>/updater.log`, since a login start has no console. */
function updaterLog(msg: string): void {
  console.log(msg)
  appendAppLog('updater.log', `${msg}\n`)
}

export function startAutoUpdate(isEnabled: () => boolean): void {
  const updater = electronUpdater.autoUpdater
  const deps: UpdateDeps = {
    updater,
    isPackaged: app.isPackaged,
    isEnabled,
    version: app.getVersion(),
    log: updaterLog,
    confirmRestart,
  }
  void checkForUpdatesOnLaunch(deps)
  if (!app.isPackaged) return
  const timer = setInterval(() => {
    if (hasDownloadedUpdate(updater)) return clearInterval(timer)
    // One attempt per tick: the next tick is the retry.
    void checkForUpdatesOnLaunch({ ...deps, retryDelaysMs: [] })
  }, PERIODIC_CHECK_MS)
  timer.unref()
}
