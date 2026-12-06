import { expect, test } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { electron } from './electron'
import { mainWindow } from './support/launch'

// The quick translate window must open from any Space, including over another app's full-screen
// one. A headless run never shows windows, so this covers how the window is set up and that
// opening it leaves the app a regular one with its Dock icon.
async function open() {
  const env = { ...(process.env as Record<string, string>) }
  delete env['ENGCLAW_E2E_QUICK_ACCESS_OFF']
  env['ENGCLAW_E2E_TRAY'] = '1'
  const app = await electron.launch({
    env,
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${mkdtempSync(join(tmpdir(), 'engclaw-e2e-quick-window-'))}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
  })
  const page = await mainWindow(app)
  await expect(page.getByTestId('nav-home')).toBeVisible()
  return { app, page }
}

const quickInfo = (app: Awaited<ReturnType<typeof open>>['app']) =>
  app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().endsWith('#/quick'),
    )
    return win
      ? {
          allWorkspaces: win.isVisibleOnAllWorkspaces(),
          onTop: win.isAlwaysOnTop(),
        }
      : null
  })

test('the quick window is on every Space and above other windows', async () => {
  const { app, page } = await open()
  await page.evaluate(() =>
    (window as unknown as { engclaw: { quick: { open(): Promise<null> } } }).engclaw.quick.open(),
  )
  await expect.poll(() => quickInfo(app)).not.toBeNull()
  // Spaces are a macOS concept: Electron's setVisibleOnAllWorkspaces is a no-op on Windows and
  // reports false there, so only the always-on-top part is checked elsewhere.
  const info = await quickInfo(app)
  expect(info).toMatchObject({ onTop: true })
  if (process.platform === 'darwin') expect(info).toMatchObject({ allWorkspaces: true })
  await app.close()
})

test('opening it again reuses the window and keeps the main window', async () => {
  const { app, page } = await open()
  const openQuick = () =>
    page.evaluate(() =>
      (window as unknown as { engclaw: { quick: { open(): Promise<null> } } }).engclaw.quick.open(),
    )
  await openQuick()
  await expect.poll(() => quickInfo(app)).not.toBeNull()
  await openQuick()
  const count = await app.evaluate(
    ({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().endsWith('#/quick'))
        .length,
  )
  expect(count).toBe(1)
  await expect(page.getByTestId('nav-home')).toBeVisible()
  await app.close()
})

// A smoke check only: a headless run never shows the window, so the switch to an accessory app
// itself is not exercised here. It needs a manual check over a full-screen app on macOS.
test('macOS: the app is still a regular one in the Dock after opening it', async () => {
  test.skip(process.platform !== 'darwin', 'macOS only')
  const { app, page } = await open()
  await page.evaluate(() =>
    (window as unknown as { engclaw: { quick: { open(): Promise<null> } } }).engclaw.quick.open(),
  )
  await expect.poll(() => quickInfo(app)).not.toBeNull()
  expect(await app.evaluate(({ app: a }) => a.dock?.isVisible())).toBe(true)
  await app.close()
})
