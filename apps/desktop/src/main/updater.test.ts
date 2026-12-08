import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ app: {}, dialog: {} }))
vi.mock('electron-updater', () => ({ default: { autoUpdater: {} } }))

import {
  checkForUpdatesManually,
  checkForUpdatesOnLaunch,
  hasDownloadedUpdate,
  type UpdateDeps,
  type UpdaterLike,
} from './updater'

function fake() {
  const handlers: Record<string, (arg: never) => void> = {}
  const updater: UpdaterLike = {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowPrerelease: false,
    on: vi.fn((event: string, cb: (arg: never) => void) => {
      handlers[event] = cb
    }) as UpdaterLike['on'],
    checkForUpdates: vi.fn(async () => null),
    quitAndInstall: vi.fn(),
  }
  return { updater, handlers }
}

const deps = (over: Partial<UpdateDeps> & { updater: UpdaterLike }): UpdateDeps => ({
  isPackaged: true,
  isEnabled: () => true,
  confirmRestart: async () => true,
  version: '1.0.0',
  sleep: async () => {},
  ...over,
})

describe('checkForUpdatesOnLaunch', () => {
  it('checks and downloads in the background when enabled', async () => {
    const { updater } = fake()
    expect(await checkForUpdatesOnLaunch(deps({ updater }))).toBe(true)
    expect(updater.checkForUpdates).toHaveBeenCalledOnce()
    expect(updater.autoDownload).toBe(true)
    expect(updater.allowPrerelease).toBe(false)
  })

  it('does nothing when the user opted out', async () => {
    const { updater } = fake()
    expect(await checkForUpdatesOnLaunch(deps({ updater, isEnabled: () => false }))).toBe(false)
    expect(updater.checkForUpdates).not.toHaveBeenCalled()
  })

  it('does nothing in an unpackaged (dev) build', async () => {
    const { updater } = fake()
    expect(await checkForUpdatesOnLaunch(deps({ updater, isPackaged: false }))).toBe(false)
    expect(updater.checkForUpdates).not.toHaveBeenCalled()
  })

  it('follows the beta channel from a prerelease build', async () => {
    const { updater } = fake()
    await checkForUpdatesOnLaunch(deps({ updater, version: '1.1.0-beta.2' }))
    expect(updater.allowPrerelease).toBe(true)
  })

  it('restarts only when the user agrees', async () => {
    for (const agree of [true, false]) {
      const { updater, handlers } = fake()
      const confirmRestart = vi.fn(async () => agree)
      await checkForUpdatesOnLaunch(deps({ updater, confirmRestart }))
      handlers['update-downloaded']?.({ version: '1.2.0' } as never)
      await vi.waitFor(() => expect(confirmRestart).toHaveBeenCalledWith('1.2.0'))
      await Promise.resolve()
      expect(updater.quitAndInstall).toHaveBeenCalledTimes(agree ? 1 : 0)
    }
  })

  it('swallows update-check failures (offline)', async () => {
    const { updater } = fake()
    updater.checkForUpdates = vi.fn(async () => {
      throw new Error('net::ERR_INTERNET_DISCONNECTED')
    })
    const log = vi.fn()
    await expect(checkForUpdatesOnLaunch(deps({ updater, log }))).resolves.toBe(true)
    expect(log).toHaveBeenCalled()
  })

  it('logs the outcome of a successful check', async () => {
    const { updater } = fake()
    const log = vi.fn()
    await checkForUpdatesOnLaunch(deps({ updater, log }))
    expect(log).toHaveBeenCalledWith('[updater] up to date (1.0.0)')
    updater.checkForUpdates = vi.fn(async () => ({
      isUpdateAvailable: true,
      updateInfo: { version: '1.2.0' },
    }))
    await checkForUpdatesOnLaunch(deps({ updater, log }))
    expect(log).toHaveBeenCalledWith('[updater] update 1.2.0 available, downloading')
  })

  it('retries a failed check, e.g. when the network is not up yet at login', async () => {
    const { updater } = fake()
    let calls = 0
    updater.checkForUpdates = vi.fn(async () => {
      if (++calls < 3) throw new Error('net::ERR_NAME_NOT_RESOLVED')
      return null
    })
    const sleep = vi.fn(async () => {})
    await checkForUpdatesOnLaunch(deps({ updater, sleep, retryDelaysMs: [10, 20, 30] }))
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(3)
    expect(sleep.mock.calls).toEqual([[10], [20]])
  })

  it('gives up after the last retry', async () => {
    const { updater } = fake()
    updater.checkForUpdates = vi.fn(async () => {
      throw new Error('offline')
    })
    await checkForUpdatesOnLaunch(deps({ updater, retryDelaysMs: [1, 1] }))
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(3)
  })

  it('stops retrying once the user switches checks off', async () => {
    const { updater } = fake()
    updater.checkForUpdates = vi.fn(async () => {
      throw new Error('offline')
    })
    let enabled = true
    const sleep = vi.fn(async () => {
      enabled = false
    })
    await checkForUpdatesOnLaunch(deps({ updater, sleep, isEnabled: () => enabled }))
    expect(updater.checkForUpdates).toHaveBeenCalledOnce()
  })

  it('asks to restart only once per downloaded version', async () => {
    const { updater, handlers } = fake()
    const confirmRestart = vi.fn(async () => false)
    await checkForUpdatesOnLaunch(deps({ updater, confirmRestart }))
    expect(hasDownloadedUpdate(updater)).toBe(false)
    handlers['update-downloaded']?.({ version: '1.2.0' } as never)
    handlers['update-downloaded']?.({ version: '1.2.0' } as never)
    await Promise.resolve()
    expect(confirmRestart).toHaveBeenCalledOnce()
    expect(hasDownloadedUpdate(updater)).toBe(true)
  })
})

describe('handler wiring', () => {
  it('registers one update-downloaded handler when the launch and manual checks both run', async () => {
    const { updater } = fake()
    await checkForUpdatesOnLaunch(deps({ updater }))
    await checkForUpdatesManually({ ...deps({ updater }), notify: async () => {} })
    const calls = (vi.mocked(updater.on).mock.calls as unknown[][]).filter(
      ([e]) => e === 'update-downloaded',
    )
    expect(calls).toHaveLength(1)
  })
})
