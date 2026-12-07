import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  Menu,
  nativeImage,
  screen,
  Tray,
} from 'electron'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  IPC,
  type QuickAccessPatch,
  type QuickAccessSettings,
  type QuickAccessState,
  type QuickAccessUpdateResult,
  type ShortcutError,
  type TranslationShown,
} from '@engclaw/ipc-contract'
import { checkShortcut } from '../shared/shortcut'
import { t } from './i18n'
import { handle } from './ipc'
import {
  autostartEntry,
  CLOSED,
  fitBounds,
  floatingBounds,
  floatingHover,
  floatingSupport,
  HIDDEN_START_ARG,
  nextToFloating,
  QUICK_MIN_SIZE,
  QUICK_SIZE,
  snapFloating,
  type FloatingPosition,
  type Hover,
  type Rect,
} from './quick-access-rules'
import type { SettingsStore } from './store/settings-store'

export interface QuickAccessHost {
  settings: SettingsStore
  resources: string
  /** A secured window showing a route of the app; not yet visible. */
  createWindow(route: string, options: Electron.BrowserWindowConstructorOptions): BrowserWindow
  showMain(route?: string): void
  /** A translation or analysis for the main window's Translate page to show as it is. */
  handOff(entry: TranslationShown): void
  hasMain(): boolean
  /** E2E headless runs keep every window hidden. */
  headless: boolean
}

/** How often the pointer is looked at while the floating button is shown. */
const POINTER_POLL_MS = 60

/** Linux desktops without a StatusNotifier host (GNOME without the extension) show no tray. */
function trayAvailable(): boolean {
  // Unpackaged builds only: CI's Linux session has no tray host, so a spec says there is one.
  if (!app.isPackaged && process.env['ENGCLAW_E2E_TRAY'] === '1') return true
  if (process.platform !== 'linux') return true
  try {
    return execFileSync(
      'gdbus',
      [
        'call',
        '--session',
        '--dest=org.freedesktop.DBus',
        '--object-path=/org/freedesktop/DBus',
        '--method=org.freedesktop.DBus.NameHasOwner',
        'org.kde.StatusNotifierWatcher',
      ],
      { timeout: 2000 },
    )
      .toString()
      .includes('true')
  } catch {
    // Not knowing counts as no tray: the app must never run with no way to open or quit it.
    return false
  }
}

/**
 * The tray icon, global shortcut, quick translate window and floating button. All of it exists only
 * while quick access is on; when it is off the app behaves as it did before.
 */
export class QuickAccess {
  private tray: Tray | null = null
  private quick: BrowserWindow | null = null
  private floating: BrowserWindow | null = null
  private pinned = false
  private shortcutState: QuickAccessState['shortcut'] = 'inactive'
  private registered: string | null = null
  private dragged = false
  private hover: Hover = CLOSED
  private pointerWatch: ReturnType<typeof setInterval> | undefined
  private quitting = false
  /** The app is an accessory one only because the quick window is shown over other Spaces. */
  private accessoryForQuick = false
  private readonly hasTray = trayAvailable()
  private readonly floatingSupport = floatingSupport(process.platform, process.env)

  constructor(private readonly host: QuickAccessHost) {
    app.on('before-quit', () => (this.quitting = true))
    app.on('will-quit', () => globalShortcut.unregisterAll())
    // A pinned quick window stays up, so the app must not stay an accessory one while the user
    // works in another window of it.
    app.on('browser-window-focus', (_event, focused) => {
      if (focused !== this.quick) this.restorePolicy()
    })
    const replace = (): void => this.placeFloating()
    screen.on('display-added', replace)
    screen.on('display-removed', replace)
    screen.on('display-metrics-changed', replace)
  }

  private get settings(): QuickAccessSettings {
    return this.host.settings.quickAccess()
  }

  /** The app stays alive with no main window. */
  get keepsRunning(): boolean {
    return !this.quitting && this.settings.enabled && this.tray !== null
  }

  state(): QuickAccessState {
    return {
      settings: this.settings,
      platform: process.platform,
      tray: this.hasTray,
      floating: this.floatingSupport,
      floatingSide: this.floatingSide(),
      floatingOpen: this.hover.open,
      shortcut: this.shortcutState,
      pinned: this.pinned,
    }
  }

  private floatingSide(): 'left' | 'right' {
    return this.host.settings.placement<FloatingPosition>('floating')?.side ?? 'right'
  }

  private broadcast(): void {
    const state = this.state()
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send(IPC.quickAccessChanged, state)
  }

  /** At launch: shows what the settings ask for, and sets up the login item the first time. */
  start(): void {
    this.apply()
    // Only once: setting it at every launch would undo a removal in the system's own settings.
    // Without a tray there is nothing to register yet, so a later launch asks again.
    if (this.settings.loginItemSet || !this.hasTray) return
    if (this.applyLoginItem())
      this.host.settings.setQuickAccess({ ...this.settings, loginItemSet: true })
  }

  /** Whether quick access will keep the app in the tray. */
  get wanted(): boolean {
    return this.settings.enabled && this.hasTray
  }

  /** Makes the tray, shortcut and windows match the settings. */
  apply(): void {
    const s = this.settings
    const on = s.enabled && this.hasTray
    if (on) this.showTray()
    else {
      this.tray?.destroy()
      this.tray = null
      this.quick?.destroy()
      this.quick = null
    }
    this.applyShortcut(on ? s.shortcut : null)
    if (on && s.floating && this.floatingSupport === 'available') this.showFloating()
    else {
      this.floating?.destroy()
      this.floating = null
      this.stopWatching()
    }
    this.refreshMenu()
  }

  private applyShortcut(accelerator: string | null): void {
    if (this.registered && this.registered !== accelerator) {
      globalShortcut.unregister(this.registered)
      this.registered = null
    }
    if (accelerator === null) this.shortcutState = 'inactive'
    else if (accelerator === '') this.shortcutState = 'off'
    else if (this.registered === accelerator) this.shortcutState = 'registered'
    else if (this.register(accelerator)) {
      this.registered = accelerator
      this.shortcutState = 'registered'
    } else this.shortcutState = 'taken'
  }

  private register(accelerator: string): boolean {
    try {
      return globalShortcut.register(accelerator, () => this.toggle())
    } catch {
      return false
    }
  }

  update(patch: QuickAccessPatch): QuickAccessUpdateResult {
    const before = this.settings
    const next = { ...before, ...patch }
    let rejected: ShortcutError | null = null
    if (patch.shortcut) {
      const check = checkShortcut(patch.shortcut, process.platform)
      if (check !== 'ok') {
        rejected = check
        next.shortcut = before.shortcut
      }
    }
    if (next.enabled && !this.hasTray) next.enabled = false
    this.host.settings.setQuickAccess(next)
    this.apply()
    // A shortcut that another application holds is given back for the one that worked.
    if (this.shortcutState === 'taken' && patch.shortcut && next.shortcut !== before.shortcut) {
      rejected = 'taken'
      this.host.settings.setQuickAccess({ ...next, shortcut: before.shortcut })
      this.apply()
    }
    if (patch.startAtLogin !== undefined || patch.enabled !== undefined) this.applyLoginItem()
    this.broadcast()
    return { state: this.state(), rejected }
  }

  /**
   * Makes the system start the app at login, or not. False when nothing was set. A failure is only
   * logged: it happens during startup, which must carry on.
   */
  private applyLoginItem(): boolean {
    // Development builds must not add themselves to the developer's login items.
    if (!app.isPackaged) return false
    const { enabled, startAtLogin } = this.settings
    // Without a tray, a login start would leave an app nobody can reach.
    const open = enabled && startAtLogin && this.hasTray
    try {
      this.writeLoginItem(open)
      return true
    } catch (error) {
      console.warn(`[quick-access] the login item could not be set: ${String(error)}`)
      return false
    }
  }

  private writeLoginItem(open: boolean): void {
    if (process.platform !== 'linux') {
      app.setLoginItemSettings({ openAtLogin: open, args: [HIDDEN_START_ARG] })
      return
    }
    const directory = join(
      process.env['XDG_CONFIG_HOME'] || join(homedir(), '.config'),
      'autostart',
    )
    const file = join(directory, 'engclaw.desktop')
    if (!open) return rmSync(file, { force: true })
    mkdirSync(directory, { recursive: true })
    writeFileSync(file, autostartEntry(process.env['APPIMAGE'] || process.execPath))
  }

  private showTray(): void {
    if (this.tray) return
    const mac = process.platform === 'darwin'
    const image = nativeImage.createFromPath(
      join(this.host.resources, 'tray', mac ? 'trayTemplate.png' : 'tray.png'),
    )
    if (mac) image.setTemplateImage(true)
    this.tray = new Tray(image)
    this.tray.setToolTip('Engclaw')
    if (!mac) this.tray.on('click', () => this.openQuick())
  }

  /** Also called when the app language changes. */
  refreshMenu(): void {
    const s = this.settings
    this.tray?.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: t('tray.quick'),
          accelerator: this.registered ?? undefined,
          registerAccelerator: false,
          click: () => this.openQuick(),
        },
        { label: t('tray.open'), click: () => this.host.showMain() },
        { type: 'separator' },
        {
          label: t('tray.floating'),
          type: 'checkbox',
          checked: s.floating && this.floatingSupport === 'available',
          enabled: this.floatingSupport === 'available',
          click: (item) => void this.update({ floating: item.checked }),
        },
        { label: t('tray.settings'), click: () => this.host.showMain('/settings?tab=quick') },
        { type: 'separator' },
        { label: t('tray.quit'), click: () => app.quit() },
      ]),
    )
  }

  private areas(): Rect[] {
    const primary = screen.getPrimaryDisplay()
    return [primary, ...screen.getAllDisplays().filter((d) => d.id !== primary.id)].map(
      (d) => d.workArea,
    )
  }

  private overEverything(win: BrowserWindow): void {
    win.setAlwaysOnTop(true, 'floating')
    win.setVisibleOnAllWorkspaces(true, {
      visibleOnFullScreen: true,
      // Without this macOS flips the Dock icon on every call.
      skipTransformProcessType: true,
    })
  }

  private createQuick(bounds: Rect): BrowserWindow {
    const win = this.host.createWindow('/quick', {
      ...bounds,
      minWidth: QUICK_MIN_SIZE.width,
      minHeight: QUICK_MIN_SIZE.height,
      frame: false,
      show: false,
      skipTaskbar: true,
      fullscreenable: false,
      maximizable: false,
      minimizable: false,
      // A macOS panel takes typing without bringing Engclaw forward (ENGC-224).
      ...(process.platform === 'darwin' && { type: 'panel' }),
    })
    this.overEverything(win)
    const remember = (): void => this.host.settings.setPlacement('quickWindow', win.getBounds())
    win.on('moved', remember)
    win.on('resized', remember)
    win.on('blur', () => {
      if (!this.pinned && !win.webContents.isDevToolsOpened()) this.hideQuick()
    })
    win.on('closed', () => {
      if (this.quick === win) this.quick = null
      this.restorePolicy()
    })
    return win
  }

  openQuick(beside?: Rect, side: 'left' | 'right' = 'right'): void {
    if (!this.settings.enabled) return
    const areas = this.areas()
    const current = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    const saved = this.host.settings.placement<Rect>('quickWindow')
    // It opens on the screen being used: a position saved on another screen only gives the size.
    const here =
      saved &&
      screen.getDisplayMatching(saved).workArea.x === current.x &&
      screen.getDisplayMatching(saved).workArea.y === current.y
    const bounds = beside
      ? nextToFloating(beside, side, current, saved ?? QUICK_SIZE)
      : here
        ? fitBounds(saved, areas, current, QUICK_SIZE)
        : fitBounds(null, areas, current, saved ?? QUICK_SIZE)
    if (!this.quick) this.quick = this.createQuick(bounds)
    const win = this.quick
    const show = (): void => {
      if (win.isDestroyed()) return
      win.setBounds(bounds)
      if (this.host.headless) return
      // macOS only lets a panel over another application's full-screen or own Space while the app
      // is an accessory one. With the main window open it is a regular app, so the panel would
      // show on the wrong Space or not at all: be an accessory app just for the showing.
      // Not needed, and so no Dock flicker, while one of our own windows has the focus: the panel
      // then opens on the Space the user is already on.
      const ownFocus = BrowserWindow.getAllWindows().some((w) => w !== win && w.isFocused())
      const restore = process.platform === 'darwin' && this.host.hasMain() && !ownFocus
      if (restore) app.setActivationPolicy('accessory')
      this.overEverything(win)
      win.show()
      win.focus()
      this.accessoryForQuick = this.accessoryForQuick || restore
    }
    if (win.webContents.isLoading()) win.once('ready-to-show', show)
    else show()
  }

  hideQuick(): void {
    const win = this.quick
    if (!win?.isVisible()) return
    // On Windows, minimising first hands the focus back to the application underneath.
    if (process.platform === 'win32') win.minimize()
    win.hide()
    this.restorePolicy()
  }

  /**
   * Back to a regular app once the quick window is gone, not while it is shown: a fixed delay
   * could pull it off another application's full-screen Space.
   */
  private restorePolicy(): void {
    if (!this.accessoryForQuick) return
    this.accessoryForQuick = false
    if (!this.quitting && this.host.hasMain()) app.setActivationPolicy('regular')
  }

  toggle(): void {
    if (this.quick?.isVisible() && this.quick.isFocused()) this.hideQuick()
    else this.openQuick()
  }

  private showFloating(): void {
    if (this.floating) return
    const win = this.host.createWindow('/floating', {
      ...floatingBounds(this.host.settings.placement('floating'), this.areas()),
      frame: false,
      transparent: true,
      resizable: false,
      focusable: false,
      hasShadow: false,
      // The system would otherwise round the corners against the screen edge too.
      roundedCorners: false,
      skipTaskbar: true,
      fullscreenable: false,
      acceptFirstMouse: true,
      show: false,
      ...(process.platform === 'darwin' && { type: 'panel' }),
    })
    this.overEverything(win)
    win.once('ready-to-show', () => {
      if (!this.host.headless) win.showInactive()
      this.placeFloating()
    })
    win.on('closed', () => {
      if (this.floating !== win) return
      this.floating = null
      this.stopWatching()
    })
    this.floating = win
    this.hover = CLOSED
    win.setIgnoreMouseEvents(true)
    // A window that lets clicks through hears nothing from the pointer, so it is looked at here.
    this.stopWatching()
    this.pointerWatch = setInterval(() => this.watchPointer(), POINTER_POLL_MS)
  }

  private stopWatching(): void {
    clearInterval(this.pointerWatch)
    this.hover = CLOSED
    this.dragged = false
  }

  private watchPointer(): void {
    const win = this.floating
    if (!win || win.isDestroyed() || this.dragged) return
    const next = floatingHover(
      this.hover,
      screen.getCursorScreenPoint(),
      win.getBounds(),
      this.floatingSide(),
      Date.now(),
    )
    const changed = next.open !== this.hover.open
    this.hover = next
    if (!changed) return
    win.setIgnoreMouseEvents(!next.open)
    this.broadcast()
  }

  /** Positioned after showing: macOS pushes a window placed beforehand back onto the screen. */
  private placeFloating(): void {
    this.floating?.setBounds(floatingBounds(this.host.settings.placement('floating'), this.areas()))
  }

  private floatingAction(action: 'drag' | 'drop' | 'open' | 'menu'): void {
    const win = this.floating
    if (!win) return
    const pointer = screen.getCursorScreenPoint()
    if (action === 'drag') {
      this.dragged = true
      const { width, height } = win.getBounds()
      win.setBounds({
        x: Math.round(pointer.x - width / 2),
        y: Math.round(pointer.y - height / 2),
        width,
        height,
      })
    } else if (action === 'drop') {
      this.dragged = false
      const at: FloatingPosition = snapFloating(pointer, this.areas())
      this.host.settings.setPlacement('floating', at)
      this.placeFloating()
      // The page keeps the side it hangs on.
      this.broadcast()
    } else if (action === 'open') {
      const at = this.host.settings.placement<FloatingPosition>('floating')
      this.openQuick(win.getBounds(), at?.side ?? 'right')
    } else {
      Menu.buildFromTemplate([
        { label: t('tray.quick'), click: () => this.openQuick() },
        { label: t('tray.hideFloating'), click: () => void this.update({ floating: false }) },
        {
          label: t('tray.floatingSettings'),
          click: () => this.host.showMain('/settings?tab=quick'),
        },
      ]).popup({ window: win })
    }
  }

  /** Running with no main window, for example after starting at login. */
  startedInBackground(): void {
    if (process.platform === 'darwin') app.setActivationPolicy('accessory')
  }

  /** The user closed the main window while the app stays in the tray; the first time, say so. */
  mainClosed(): void {
    this.startedInBackground()
    if (this.settings.toldStillRunning || this.host.headless) return
    this.host.settings.setQuickAccess({ ...this.settings, toldStillRunning: true })
    void dialog.showMessageBox({
      message: t('tray.closedTitle'),
      detail: t('tray.closedBody'),
      buttons: [t('tray.ok')],
    })
  }

  mainOpened(): void {
    if (process.platform === 'darwin') {
      app.setActivationPolicy('regular')
      void app.dock?.show()
    }
  }

  /** After "delete all data": back to the defaults. */
  reset(): void {
    this.apply()
    this.applyLoginItem()
    if (!this.host.hasMain()) this.host.showMain()
    this.broadcast()
  }

  registerHandlers(): void {
    handle(IPC.quickAccessGet, () => this.state())
    handle(IPC.quickAccessUpdate, (patch) => this.update(patch))
    handle(IPC.quickWindowOpen, () => {
      this.openQuick()
      return null
    })
    handle(IPC.quickWindowHide, () => {
      this.hideQuick()
      return null
    })
    handle(IPC.quickWindowPin, ({ pinned }) => {
      this.pinned = pinned
      this.broadcast()
      return null
    })
    handle(IPC.quickWindowOpenMain, ({ route, show }) => {
      this.hideQuick()
      if (show) this.host.handOff(show)
      this.host.showMain(route)
      return null
    })
    handle(IPC.floatingAction, ({ action }) => {
      this.floatingAction(action)
      return null
    })
  }
}
