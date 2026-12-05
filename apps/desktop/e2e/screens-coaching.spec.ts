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
      window.location.hash = '#/screens/coaching'
    })
    await expect(page.getByTestId('screens-coaching')).toBeVisible({ timeout: 1500 })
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
const clipped = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid^="frame-"]')]
      .filter((frame) =>
        [
          ...frame.querySelectorAll<HTMLElement>('.overflow-auto, .overflow-hidden.rounded-lg'),
        ].some((box) => box.scrollWidth > box.clientWidth + 1),
      )
      .map((frame) => frame.getAttribute('data-testid')),
  )

/** Transcripts that need scrolling, with how much. Informative: a transcript may scroll. */
const scrolling = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid^="frame-"]')].flatMap((frame) => {
      const box = frame.querySelector<HTMLElement>('section [role="group"].overflow-auto')
      return box && box.scrollHeight > box.clientHeight + 1
        ? [`${frame.dataset['testid']} +${box.scrollHeight - box.clientHeight}px`]
        : []
    }),
  )

for (const [text, dir] of [
  ['en', 'ltr'],
  ['long', 'ltr'],
  ['en', 'rtl'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`coaching screens at 960x600 in ${text}/${dir}/${theme}: accessible, no clipping`, async () => {
      const { app, page } = await open()
      await page.getByTestId(`lang-${text}`).click()
      await page.getByTestId(`dir-${dir}`).click()
      await page.getByTestId(`ds-theme-${theme}`).click()
      await page.getByTestId('size-960').click()
      expect(await serious(page)).toEqual([])
      expect(await clipped(page)).toEqual([])
      if (text === 'en') console.log(dir, theme, (await scrolling(page)).join(', '))
      const out = process.env['SCREENSHOTS']
      if (out && text === 'en') {
        mkdirSync(out, { recursive: true })
        for (const frame of await page.locator('[data-testid^="frame-"]').all())
          await frame.screenshot({
            path: join(out, `${dir}-${theme}-${await frame.getAttribute('data-testid')}.png`),
          })
      }
      await app.close()
    })
  }
}
