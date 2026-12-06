import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { launchApp } from '../e2e/support/launch'

// The still pictures of the README and the user guide. Run with: bunx playwright test -c
// playwright.media.config.ts screens (needs a build).
const OUT = join(__dirname, '../../../docs/media')

test('Home and the dictionary step of setup', async () => {
  const saved = process.env['ENGCLAW_E2E_SKIP_ONBOARDING']
  process.env['ENGCLAW_E2E_SKIP_ONBOARDING'] = ''
  const { app, page } = await launchApp()
  process.env['ENGCLAW_E2E_SKIP_ONBOARDING'] = saved
  await page.setViewportSize({ width: 960, height: 620 })
  await page.evaluate(() =>
    (
      window as unknown as { engclaw: { app: { updateSettings(s: object): Promise<unknown> } } }
    ).engclaw.app.updateSettings({ theme: 'light' }),
  )
  await page.reload()
  await page.getByTestId('onboarding-skip').click()
  await page.getByTestId('onboarding-skip').click()
  await expect(page.getByTestId('onboarding-dictionaries')).toBeVisible()
  await expect(page.getByTestId('onboarding-continue')).toBeEnabled()
  // Let the button's colour finish changing.
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(OUT, 'setup.png'), scale: 'css' })
  for (let step = 0; step < 3; step++) await page.getByTestId('onboarding-skip').click()
  await page.getByTestId('onboarding-home').click()
  await expect(page.getByTestId('home')).toBeVisible()
  await page.screenshot({ path: join(OUT, 'home.png'), scale: 'css' })
  await app.close()
})
