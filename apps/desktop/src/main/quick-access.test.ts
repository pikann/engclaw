import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickAccessPatch, QuickAccessSettings } from '@engclaw/ipc-contract'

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
const system = vi.hoisted(() => ({
  /** Answers the question whether a Linux desktop has a tray. */
  execFileSync: vi.fn(() => Buffer.from('(true,)')),
  mkdirSync: vi.fn(),
  writeFileSync: vi.fn(),
  rmSync: vi.fn(),
}))
vi.mock('node:child_process', () => ({ execFileSync: system.execFileSync }))
vi.mock('node:fs', () => ({
  mkdirSync: system.mkdirSync,
  writeFileSync: system.writeFileSync,
  rmSync: system.rmSync,
}))
vi.mock('./ipc', () => ({ handle: vi.fn() }))
vi.mock('./i18n', () => ({ t: (key: string) => key }))

const { QuickAccess } = await import('./quick-access')

const realPlatform = process.platform
/** The login item differs per system, so each test says which one it is about. */
const on = (platform: NodeJS.Platform) =>
  Object.defineProperty(process, 'platform', { value: platform })
afterAll(() => on(realPlatform))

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
    handOff: vi.fn(),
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
  beforeEach(() => {
    vi.clearAllMocks()
    on('darwin')
    electron.app.isPackaged = true
  })
  afterAll(() => (electron.app.isPackaged = false))

  /** `apply` needs a real tray and windows. */
  const started = (stored: object = {}) => {
    const parts = setup(stored)
    vi.spyOn(parts.quick, 'apply').mockImplementation(() => {})
    return parts
  }

  it('has quick access, its shortcut, the floating button and start at login on', () => {
    expect(QuickAccessSettings.parse({})).toMatchObject({
      enabled: true,
      shortcut: 'Alt+Shift+T',
      floating: true,
      startAtLogin: true,
    })
  })

  it('opens the quick window on Translate unless Analyze is chosen', () => {
    expect(QuickAccessSettings.parse({}).defaultAction).toBe('translate')
    expect(QuickAccessPatch.parse({ defaultAction: 'analyze' })).toEqual({
      defaultAction: 'analyze',
    })
    expect(QuickAccessPatch.safeParse({ defaultAction: 'correct' }).success).toBe(false)
  })

  it('registers the login item once, so a later removal by the system settings stays', () => {
    const { quick, settings } = started()
    quick.start()
    quick.start()
    expect(electron.app.setLoginItemSettings).toHaveBeenCalledTimes(1)
    expect(electron.app.setLoginItemSettings.mock.calls[0]).toMatchObject([{ openAtLogin: true }])
    expect(settings().loginItemSet).toBe(true)
  })

  it('leaves the login items of a development build alone', () => {
    electron.app.isPackaged = false
    const { quick, settings } = started()
    quick.start()
    expect(electron.app.setLoginItemSettings).not.toHaveBeenCalled()
    expect(settings().loginItemSet).toBe(false)
  })

  it('waits for a desktop with a tray before counting the login item as set up', () => {
    on('linux')
    system.execFileSync.mockReturnValueOnce(Buffer.from('(false,)'))
    const without = started()
    without.quick.start()
    expect(system.writeFileSync).not.toHaveBeenCalled()
    expect(without.settings().loginItemSet).toBe(false)

    const later = started(without.settings())
    later.quick.start()
    expect(system.writeFileSync).toHaveBeenCalledTimes(1)
    expect(later.settings().loginItemSet).toBe(true)
  })

  it('carries on starting when the login item cannot be written, and tries again next time', () => {
    on('linux')
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    system.mkdirSync.mockImplementationOnce(() => {
      throw new Error('EROFS: read-only file system')
    })
    const { quick, settings } = started()
    expect(() => quick.start()).not.toThrow()
    expect(settings().loginItemSet).toBe(false)
    expect(log).toHaveBeenCalled()

    quick.start()
    expect(settings().loginItemSet).toBe(true)
    log.mockRestore()
  })
})
