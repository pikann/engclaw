import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickAccessSettings } from '@engclaw/ipc-contract'

const electron = vi.hoisted(() => ({
  app: {
    on: vi.fn(),
    setActivationPolicy: vi.fn(),
    setLoginItemSettings: vi.fn(),
    dock: { show: vi.fn() },
    isPackaged: false,
  },
  dialog: { showMessageBox: vi.fn(() => Promise.resolve()) },
  screen: { on: vi.fn() },
}))
vi.mock('electron', () => ({
  ...electron,
  BrowserWindow: {},
  globalShortcut: {},
  Menu: {},
  nativeImage: {},
  Tray: class {},
}))
vi.mock('./ipc', () => ({ handle: vi.fn() }))
vi.mock('./i18n', () => ({ t: (key: string) => key }))

const { QuickAccess } = await import('./quick-access')

function setup(stored: object = {}) {
  let settings = QuickAccessSettings.parse(stored)
  const quick = new QuickAccess({
    settings: {
      quickAccess: () => settings,
      setQuickAccess: (next: typeof settings) => (settings = next),
    } as never,
    resources: '',
    createWindow: vi.fn(),
    showMain: vi.fn(),
    hasMain: () => false,
    headless: false,
  })
  return { quick, settings: () => settings }
}

describe('explaining that the app keeps running', () => {
  beforeEach(() => vi.clearAllMocks())

  it('is kept for the first window the user closes, not used up by a login start', () => {
    const { quick, settings } = setup()
    quick.startedInBackground()
    expect(electron.dialog.showMessageBox).not.toHaveBeenCalled()
    expect(settings().toldStillRunning).toBe(false)

    quick.mainClosed()
    quick.mainClosed()
    expect(electron.dialog.showMessageBox).toHaveBeenCalledTimes(1)
    expect(settings().toldStillRunning).toBe(true)
  })
})

describe('out of the box', () => {
  beforeEach(() => vi.clearAllMocks())

  it('has quick access, its shortcut, the floating button and start at login on', () => {
    expect(QuickAccessSettings.parse({})).toMatchObject({
      enabled: true,
      shortcut: 'Alt+Shift+T',
      floating: true,
      startAtLogin: true,
    })
  })

  it('registers the login item once, so a later removal by the system settings stays', () => {
    electron.app.isPackaged = true
    const { quick, settings } = setup()
    vi.spyOn(quick, 'apply').mockImplementation(() => {})
    quick.start()
    quick.start()
    if (process.platform !== 'linux') {
      expect(electron.app.setLoginItemSettings).toHaveBeenCalledTimes(1)
      expect(electron.app.setLoginItemSettings.mock.calls[0]).toMatchObject([{ openAtLogin: true }])
    }
    expect(settings().loginItemSet).toBe(true)
    electron.app.isPackaged = false
  })

  it('leaves the login items of a development build alone', () => {
    const { quick, settings } = setup()
    vi.spyOn(quick, 'apply').mockImplementation(() => {})
    quick.start()
    expect(electron.app.setLoginItemSettings).not.toHaveBeenCalled()
    expect(settings().loginItemSet).toBe(false)
  })
})
