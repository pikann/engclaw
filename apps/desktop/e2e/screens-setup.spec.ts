import { expect, test, type Page } from '@playwright/test'
import { electron } from './electron'
import axe from 'axe-core'
import { join } from 'node:path'

// Needs a build with VITE_DESIGN_SYSTEM=1 (the gallery routes are absent from release builds).
async function open() {
  const app = await electron.launch({
    args: [join(__dirname, '..'), ...(process.env['CI'] ? ['--no-sandbox'] : [])],
  })
  const page = await app.firstWindow()
  await expect(async () => {
    await page.evaluate(() => {
      window.location.hash = '#/screens/setup'
    })
    await expect(page.getByTestId('screens-setup')).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 15_000 })
  return { app, page }
}

async function serious(page: Page) {
  await page.waitForTimeout(400)
  // A hidden (headless) window produces no frames on Linux/Windows, which freezes theme colour
  // transitions half-way; drop them so axe reads the final colours.
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = '*, *::before, *::after { transition: none !important }'
    document.head.append(style)
  })
  await page.evaluate(axe.source)
  const violations = await page.evaluate(async () => {
    const r = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
    })
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      targets: v.nodes.map((n) => n.target.join(' ')),
    }))
  })
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.targets.join(' | ')}`)
}

/** Frames, or scrolling bodies inside them, whose content is wider than the box. */
async function clipped(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid^="frame-"]')]
      .filter((frame) =>
        [
          ...frame.querySelectorAll<HTMLElement>(
            ':scope > [role="group"], [data-testid="launcher-scroll"], [data-testid="onboarding-scroll"]',
          ),
        ].some((box) => box.scrollWidth > box.clientWidth + 1),
      )
      .map((frame) => frame.getAttribute('data-testid')),
  )
}

/** Home frames that need vertical scrolling: all feature cards must be visible at once. */
async function homeScrolls(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid="launcher-scroll"]')]
      .filter((box) => box.scrollHeight > box.clientHeight + 1)
      .map(
        (box) =>
          `${box.closest('figure')?.getAttribute('data-testid')} +${box.scrollHeight - box.clientHeight}px`,
      ),
  )
}

const VARIANTS = [
  ['en', 'ltr'],
  ['vi', 'ltr'],
  ['long', 'ltr'],
  ['en', 'rtl'],
] as const

for (const [text, dir] of VARIANTS) {
  for (const theme of ['light', 'dark'] as const) {
    test(`setup screens at 960x600 in ${text}/${dir}/${theme}: accessible, no clipping`, async () => {
      const { app, page } = await open()
      await page.getByTestId(`lang-${text}`).click()
      await page.getByTestId(`dir-${dir}`).click()
      await page.getByTestId(`ds-theme-${theme}`).click()
      await page.getByTestId('size-960').click()
      expect(await serious(page)).toEqual([])
      expect(await clipped(page)).toEqual([])
      expect(await homeScrolls(page)).toEqual([])
      await app.close()
    })
  }
}

test('Home offers every feature, and only what works for Mandarin learners', async () => {
  const { app, page } = await open()
  const frame = (id: string) => page.getByTestId(`frame-launcher-${id}`)
  await expect(frame('ready').locator('a[data-testid^="launcher-"]')).toHaveCount(8)
  await expect(frame('ready').locator('[data-testid^="launcher-notice-"]')).toHaveCount(0)
  await expect(frame('mandarin').locator('a[data-testid^="launcher-"]')).toHaveCount(6)
  await expect(frame('mandarin').getByTestId('launcher-game')).toHaveCount(0)
  for (const state of ['missing', 'update', 'downloading', 'offline'])
    await expect(frame(state).getByTestId(`launcher-notice-${state}`)).toBeVisible()
  await app.close()
})

test('several dictionaries can be used, with one default', async () => {
  const { app, page } = await open()
  await page.getByTestId('lang-en').click()
  const frame = page.getByTestId('frame-dictionary-more')
  const row = (name: string) => frame.getByRole('listitem').filter({ hasText: name })
  const vi = row('English – Vietnamese')
  const french = row('English – French')
  const builtIn = row('English – English')
  await expect(vi.getByText('Default', { exact: true })).toBeVisible()
  await french.getByRole('switch').click()
  await expect(frame.getByRole('switch', { checked: true })).toHaveCount(3)
  await expect(frame.getByRole('button', { name: 'Download and continue (40 MB)' })).toBeVisible()
  await french.getByRole('button', { name: /Set as default/ }).click()
  await expect(french.getByText('Default', { exact: true })).toBeVisible()
  await expect(vi.getByText('Default', { exact: true })).toHaveCount(0)
  // Switching off the default passes it on, and the last dictionary stays on.
  await french.getByRole('switch').click()
  await expect(vi.getByText('Default', { exact: true })).toBeVisible()
  await vi.getByRole('switch').click()
  await expect(builtIn.getByText('Default', { exact: true })).toBeVisible()
  await expect(builtIn.getByRole('switch')).toBeDisabled()
  await expect(frame.getByRole('button', { name: 'Continue' })).toBeEnabled()
  await app.close()
})
