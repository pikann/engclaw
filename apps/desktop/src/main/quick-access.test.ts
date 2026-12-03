import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickAccessSettings } from '@engclaw/ipc-contract'

const electron = vi.hoisted(() => ({
  app: { on: vi.fn(), setActivationPolicy: vi.fn(), dock: { show: vi.fn() }, isPackaged: false },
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

function setup() {
  let settings = QuickAccessSettings.parse({ enabled: true })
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
