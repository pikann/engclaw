// Layout check for any interface language, run on the real app at its minimum window size.
//   E2E_LOCALE=en-XA bunx playwright test e2e/i18n-layout.spec.ts   (default: the pseudo-locale)
//   E2E_LOCALE=de    bunx playwright test e2e/i18n-layout.spec.ts   (a locale wave task)
// Needs a build with VITE_DESIGN_SYSTEM=1 for en-XA (the pseudo-locale is absent from release builds).
// Screenshots of every main screen are attached to the report and saved under test-results/.
import { expect, test, type Page } from '@playwright/test'
import { electron } from './electron'
import { join } from 'node:path'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const LOCALE = process.env['E2E_LOCALE'] ?? 'en-XA'
const SCREENS = ['home', 'practice', 'sounds', 'translate', 'history', 'settings', 'game'] as const
const SIZE = { width: 960, height: 600 } // the app's minimum window size

async function launch() {
  const userData = mkdtempSync(join(tmpdir(), 'engclaw-e2e-i18n-'))
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ language: LOCALE }))
  const app = await electron.launch({
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${userData}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
  })
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }, s) => {
    for (const w of BrowserWindow.getAllWindows()) w.setContentSize(s.width, s.height)
  }, SIZE)
  return { app, page }
}

/** Text that is cut off without an ellipsis, or a page that scrolls sideways. */
async function clipped(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    const root = document.documentElement
    if (root.scrollWidth > root.clientWidth) out.push('page scrolls horizontally')
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (!el.textContent?.trim() || el.children.length > 0) continue
      const style = getComputedStyle(el)
      const hidden = style.display === 'none' || style.visibility === 'hidden'
      // Visually hidden on purpose (sr-only): clipped to nothing.
      const srOnly =
        el.matches('.sr-only') ||
        el.closest('.sr-only') !== null ||
        (style.position === 'absolute' && (style.clip !== 'auto' || style.clipPath !== 'none'))
      if (hidden || srOnly || el.offsetWidth === 0) continue
      const cuts = ['hidden', 'clip'].includes(style.overflowX)
      if (cuts && style.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1)
        out.push(`${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 40)}" is clipped`)
      const box = el.getBoundingClientRect()
      if (box.right > window.innerWidth + 1 || box.left < -1)
        out.push(
          `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 40)}" leaves the window`,
        )
    }
    return out
  })
}

test(`main screens in ${LOCALE} at ${SIZE.width}x${SIZE.height}: no clipped or overflowing text`, async () => {
  const testInfo = test.info()
  const { app, page } = await launch()
  await expect(page.getByTestId('home')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', LOCALE)
  const problems: string[] = []
  for (const key of SCREENS) {
    await page.getByTestId(`nav-${key}`).click()
    await expect(page.getByTestId(`nav-${key}`)).toHaveAttribute('aria-current', 'page')
    // The one-time question on the first visit to Translate.
    if (key === 'translate') {
      await expect(page.getByTestId('quick-access-prompt')).toBeVisible()
      for (const p of await clipped(page)) problems.push(`quick access prompt: ${p}`)
      await page.getByTestId('quick-access-no').click()
    }
    await page.waitForTimeout(300)
    const shot = await page.screenshot({ path: testInfo.outputPath(`${LOCALE}-${key}.png`) })
    await testInfo.attach(`${LOCALE}-${key}`, { body: shot, contentType: 'image/png' })
    for (const p of await clipped(page)) problems.push(`${key}: ${p}`)
  }
  expect(problems).toEqual([])
  await app.close()
})

// Chinese, Japanese and Korean have no spaces to break at: check the CSS wraps them in a column.
const CJK = {
  zh: '这是一个很长的句子，用来检查中文文本在狭窄的栏目里是否会正确换行，而不是溢出到旁边。',
  ja: 'これは、狭い列の中で日本語の文章が正しく折り返されるかどうかを確認するための長い文です。',
  ko: '이것은 좁은 열 안에서 한국어 문장이 올바르게 줄바꿈되는지 확인하기 위한 긴 문장입니다.',
} as const

test('Chinese, Japanese and Korean text wraps inside a narrow column', async () => {
  const { app, page } = await launch()
  await expect(page.getByTestId('home')).toBeVisible()
  const results = await page.evaluate((samples) => {
    const out: Record<
      string,
      { wrapped: boolean; overflow: boolean; lineBreak: string; wordBreak: string }
    > = {}
    for (const [lang, text] of Object.entries(samples)) {
      const el = document.createElement('p')
      el.lang = lang
      el.textContent = text
      el.style.cssText = 'width:160px;position:fixed;top:0;left:0;font-size:14px'
      document.body.append(el)
      const style = getComputedStyle(el)
      out[lang] = {
        wrapped: el.getBoundingClientRect().height > parseFloat(style.lineHeight || '20') * 1.5,
        overflow: el.scrollWidth > el.clientWidth,
        lineBreak: style.lineBreak,
        wordBreak: style.wordBreak,
      }
      el.remove()
    }
    return out
  }, CJK)
  for (const lang of Object.keys(CJK)) {
    expect(results[lang]!.wrapped, `${lang} wraps`).toBe(true)
    expect(results[lang]!.overflow, `${lang} does not overflow`).toBe(false)
  }
  expect(results['zh']!.lineBreak).toBe('strict')
  expect(results['ja']!.lineBreak).toBe('strict')
  expect(results['ko']!.wordBreak).toBe('keep-all')
  await app.close()
})
