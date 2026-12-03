import { expect, test, type Page } from '@playwright/test'
import axe from 'axe-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { electron } from './electron'

// Needs a build with VITE_DESIGN_SYSTEM=1 (the gallery routes are absent from release builds).
async function open() {
  const app = await electron.launch({
    args: [join(__dirname, '..'), ...(process.env['CI'] ? ['--no-sandbox'] : [])],
  })
  const page = await app.firstWindow()
  await expect(async () => {
    await page.evaluate(() => {
      window.location.hash = '#/screens/translate'
    })
    await expect(page.getByTestId('screens-translate')).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 15_000 })
  return { app, page }
}

async function serious(page: Page) {
  await page.waitForTimeout(400)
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
    .map((v) => `${v.id}: ${v.targets.slice(0, 5).join(' | ')}`)
}

/** Frames, or scrolling bodies inside them, whose content is wider than the box. */
async function clipped(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid^="frame-"]')]
      .filter((frame) =>
        [...frame.querySelectorAll<HTMLElement>('.overflow-auto, .overflow-hidden.rounded-lg')]
          // The floating button is meant to hang over the screen edge.
          .filter(() => !frame.dataset['testid']!.startsWith('frame-float'))
          .some((box) => box.scrollWidth > box.clientWidth + 1),
      )
      .map((frame) => frame.getAttribute('data-testid')),
  )
}

async function homeScrolls(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid="launcher-scroll"]')]
      .filter((box) => box.scrollHeight > box.clientHeight + 1)
      .map((box) => `+${box.scrollHeight - box.clientHeight}px`),
  )
}

for (const [text, dir] of [
  ['en', 'ltr'],
  ['long', 'ltr'],
  ['en', 'rtl'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`translate screens at 960x600 in ${text}/${dir}/${theme}: accessible, no clipping`, async () => {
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

// Screenshots for the design review: ENGCLAW_SHOTS=<dir> bunx playwright test screens-translate
test('design screenshots', async () => {
  const dir = process.env['ENGCLAW_SHOTS']
  test.skip(!dir, 'only when ENGCLAW_SHOTS is set')
  mkdirSync(dir!, { recursive: true })
  const { app, page } = await open()
  await page.getByTestId('size-960').click()
  const shot = async (name: string, id: string) =>
    page.getByTestId(`frame-${id}`).screenshot({ path: join(dir!, `${name}.png`) })
  for (const theme of ['light', 'dark'] as const) {
    await page.getByTestId(`ds-theme-${theme}`).click()
    await page.waitForTimeout(600)
    for (const id of [
      'home-ready',
      'results-options',
      'results-unsure',
      'results-word',
      'results-correction',
      'results-correct',
      'results-long',
      'results-rtlText',
      'problems-noProvider',
      'problems-loading',
      'problems-tooLong',
      'problems-quota',
      'history-history',
      'quick-options',
      'quick-correction',
      'quick-dictionary',
      'float-rest',
      'float-menu',
      'tray-macos',
      'tray-windows',
      'access-prompt',
      'access-on',
      'access-taken',
    ])
      await shot(`${id}-${theme}`, id)
  }
  await page.getByTestId('ds-theme-light').click()
  await page.getByTestId('dir-rtl').click()
  await page.waitForTimeout(600)
  await shot('results-options-rtl', 'results-options')
  await app.close()
})
