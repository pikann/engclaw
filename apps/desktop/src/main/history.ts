import { app, BrowserWindow, dialog, shell } from 'electron'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { IPC, type HistoryFileResult } from '@engclaw/ipc-contract'
import { t } from './i18n'
import { handle } from './ipc'
import { isAllowedExternalUrl } from './security-policy'
import { DEFAULT_PROVIDERS } from '../utility/sessions'
import { startOnboarding } from './onboarding'
import { openStore, type Store } from './store'

const MIC_SETTINGS_URL: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  win32: 'ms-settings:privacy-microphone',
}

const filters = (): Electron.FileFilter[] => [{ name: 'JSON', extensions: ['json'] }]

/** Opens the SQLite store in `userData` and registers history + app-settings channels. */
export function registerStoreHandlers(onDeleteAll: () => void = () => {}): Store {
  const dbPath = join(app.getPath('userData'), 'engclaw.db')
  // The database is created on every launch, so finding one means the app has run before.
  const existing = existsSync(dbPath)
  const store = openStore(dbPath)
  startOnboarding(store.settings, {
    existing,
    // Unpackaged builds only: E2E tests start on Home.
    skip: !app.isPackaged && process.env['ENGCLAW_E2E_SKIP_ONBOARDING'] === '1',
  })
  // Unpackaged builds only: E2E tests run without the tray, global shortcut and floating button
  // unless they are about them.
  if (!app.isPackaged && process.env['ENGCLAW_E2E_QUICK_ACCESS_OFF'] === '1')
    store.settings.initQuickAccess({ enabled: false })
  const parent = (e: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender)

  handle(IPC.historySave, (req) => store.history.save(req))
  handle(IPC.historyList, (req) => ({
    attempts: store.history.list(req?.limit, req?.offset, req?.videoId, req?.language),
    total: store.history.count(req?.videoId, req?.language),
  }))
  handle(IPC.historyAudio, ({ id }) => store.history.audio(id))
  handle(IPC.historyDelete, ({ id }) => store.history.remove(id))

  handle(IPC.historyExport, async (_req, event): Promise<HistoryFileResult> => {
    const win = parent(event)
    const options: Electron.SaveDialogOptions = {
      title: t('dialog.exportHistory'),
      defaultPath: join(app.getPath('documents'), 'engclaw-history.json'),
      filters: filters(),
    }
    const res = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)
    if (res.canceled || !res.filePath) return { status: 'cancelled' }
    try {
      const file = store.exportData()
      await writeFile(res.filePath, JSON.stringify(file))
      return { status: 'exported', count: file.attempts.length, path: res.filePath }
    } catch (e) {
      return { status: 'error', message: e instanceof Error ? e.message : String(e) }
    }
  })

  handle(IPC.historyImport, async (_req, event): Promise<HistoryFileResult> => {
    const win = parent(event)
    const options: Electron.OpenDialogOptions = {
      title: t('dialog.importHistory'),
      properties: ['openFile'],
      filters: filters(),
    }
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    const picked = res.filePaths[0]
    if (res.canceled || !picked) return { status: 'cancelled' }
    try {
      const raw: unknown = JSON.parse(await readFile(picked, 'utf8'))
      return { status: 'imported', ...store.importData(raw) }
    } catch (e) {
      return { status: 'error', message: e instanceof Error ? e.message : String(e) }
    }
  })

  handle(IPC.appGetSettings, () => store.settings.get())
  handle(IPC.appUpdateSettings, (patch) => store.settings.update(patch))
  handle(IPC.appDeleteAllData, () => {
    store.deleteAll()
    onDeleteAll()
    return null
  })
  handle(IPC.appOpenMicSettings, async () => {
    const url = MIC_SETTINGS_URL[process.platform]
    if (!url) return false
    await shell.openExternal(url)
    return true
  })
  handle(IPC.appOpenExternal, async ({ url }) => {
    if (!isAllowedExternalUrl(url)) return false
    try {
      await shell.openExternal(url)
      return true
    } catch {
      return false
    }
  })
  handle(IPC.appGetEnvironment, () => ({
    appVersion: app.getVersion(),
    platform: process.platform,
    osVersion: os.release(),
    arch: process.arch,
    electronVersion: process.versions.electron ?? '',
    executionProviders: DEFAULT_PROVIDERS,
  }))
  return store
}
