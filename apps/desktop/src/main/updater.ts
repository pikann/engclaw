import { app, dialog } from 'electron'
import electronUpdater from 'electron-updater'
import { t } from './i18n'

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
}

const wired = new WeakSet<object>()

/** Registers the restart prompt and error log once per updater, however many entry points run. */
function ensureHandlers(deps: Pick<UpdateDeps, 'updater' | 'confirmRestart' | 'log'>): void {
  const { updater } = deps
  if (wired.has(updater)) return
  wired.add(updater)
  updater.on('update-downloaded', (info) => {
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
  try {
    await updater.checkForUpdates()
  } catch (e) {
    deps.log?.(`[updater] ${String(e)}`)
  }
  return true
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
    log: console.log,
    confirmRestart,
    notify: async (title, message) => {
      await dialog.showMessageBox({ type: 'info', title, message, buttons: [t('dialog.ok')] })
    },
  })
}

export function startAutoUpdate(isEnabled: () => boolean): void {
  void checkForUpdatesOnLaunch({
    updater: electronUpdater.autoUpdater,
    isPackaged: app.isPackaged,
    isEnabled,
    version: app.getVersion(),
    log: console.log,
    confirmRestart,
  })
}
