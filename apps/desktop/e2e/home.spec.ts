import { expect, test, type Page } from '@playwright/test'
import axe from 'axe-core'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { electron } from './electron'
import { configureProvider } from './support/converse'
import { chooseLearningLanguage } from './support/learning-language'

const FEATURES = [
  'practice',
  'shadowing',
  'converse',
  'game',
  'sounds',
  'dictionary',
  'flashcards',
] as const

const profile = () => mkdtempSync(join(tmpdir(), 'engclaw-e2e-'))

async function launch(userData = profile(), env: Record<string, string> = {}) {
  const app = await electron.launch({
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${userData}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
    env: { ...(process.env as Record<string, string>), ...env },
  })
  const page = await app.firstWindow()
  await expect(page.getByTestId('home')).toBeVisible()
  return { app, page }
}

const card = (page: Page, key: string) => page.getByTestId(`launcher-${key}`)
const notices = (page: Page) => page.locator('[data-testid^="launcher-notice-"]')

/** A profile with a stub catalog of one model, installed as the given version. */
function oneModel(installed: 'current' | 'old') {
  const userData = profile()
  const file = { path: 'model.bin', size: 4, sha256: '0'.repeat(64) }
  const catalog = join(userData, 'catalog.json')
  const model = {
    id: 'tts-ref',
    name: 'Reference voice',
    license: 'Apache-2.0',
    repo: 'engclaw/stub',
    revision: 'current',
    files: [file],
  }
  writeFileSync(catalog, JSON.stringify({ models: [model] }))
  const folder = join(userData, 'models', model.id, installed)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, file.path), 'stub')
  writeFileSync(
    join(folder, '.engclaw-model.json'),
    JSON.stringify({ id: model.id, files: [file] }),
  )
  return { userData, env: { ENGCLAW_E2E_CATALOG: catalog } }
}

test('Home offers every feature and asks for the models only', async () => {
  const { app, page } = await launch()
  for (const key of FEATURES) await expect(card(page, key)).toBeVisible()
  await expect(notices(page)).toHaveCount(1)
  await expect(page.getByTestId('launcher-notice-missing')).toBeVisible()
  await page.getByTestId('launcher-download').click()
  await expect(page.getByTestId('model-download-dialog')).toBeVisible()
  await page.keyboard.press('Escape')

  for (const key of FEATURES) {
    await card(page, key).click()
    await expect(page.getByTestId(`nav-${key}`)).toHaveAttribute('aria-current', 'page')
    await page.getByTestId('nav-home').click()
  }
  await app.close()
})

test('the Converse card follows the real AI provider', async () => {
  const { app, page } = await launch()
  await expect(card(page, 'converse')).toContainText('Needs an AI provider')
  await page.getByTestId('nav-history').click()
  await configureProvider(page, 'http://127.0.0.1:9/v1')
  await page.getByTestId('nav-home').click()
  await expect(card(page, 'converse')).toBeVisible()
  await expect(card(page, 'converse')).not.toContainText('Needs an AI provider')
  await app.close()
})

test('with nothing to do, Home shows no notice', async () => {
  const { userData, env } = oneModel('current')
  const { app, page } = await launch(userData, env)
  await expect(card(page, 'practice')).toBeVisible()
  await expect(page.getByTestId('footer-models')).toHaveText('Models ready')
  await expect(notices(page)).toHaveCount(0)
  await app.close()
})

test('an outdated model reads as an update, on Home and in the status bar', async () => {
  const { userData, env } = oneModel('old')
  const { app, page } = await launch(userData, env)
  await expect(page.getByTestId('launcher-notice-update')).toContainText('Updating frees')
  await expect(page.getByTestId('launcher-download')).toContainText('Update')
  await expect(page.getByTestId('footer-models')).toHaveText('Model updates available')
  await app.close()
})

test('a download in progress shows on Home', async () => {
  const body = Buffer.alloc(1_000_000, 1)
  // Half the file, then silence: the download stays in progress for as long as we look.
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-length': body.length })
    res.write(body.subarray(0, body.length / 2))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const userData = profile()
  const catalog = join(userData, 'catalog.json')
  writeFileSync(
    catalog,
    JSON.stringify({
      models: [
        {
          id: 'tts-ref',
          name: 'Reference voice',
          license: 'Apache-2.0',
          repo: 'engclaw/stub',
          revision: 'current',
          files: [{ path: 'model.bin', size: body.length, sha256: '0'.repeat(64) }],
        },
      ],
    }),
  )
  const { app, page } = await launch(userData, {
    ENGCLAW_E2E_CATALOG: catalog,
    ENGCLAW_E2E_MODELS_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  })
  await page.getByTestId('launcher-download').click()
  await page.getByTestId('model-download-start').click()
  await expect(page.getByTestId('launcher-notice-downloading')).toBeAttached()
  await expect(notices(page)).toHaveCount(1)
  await app.close()
  server.closeAllConnections()
  server.close()
})

test('a Mandarin learner sees only what works', async () => {
  const { app, page } = await launch()
  await chooseLearningLanguage(page, 'zh')
  for (const key of ['practice', 'shadowing', 'converse', 'dictionary'])
    await expect(card(page, key)).toBeVisible()
  await expect(card(page, 'game')).toHaveCount(0)
  await expect(card(page, 'sounds')).toHaveCount(0)
  // Home's own notice covers the new language's models; no second banner.
  await expect(page.getByTestId('launcher-notice-missing')).toBeVisible()
  await expect(page.getByTestId('language-models-offer')).toHaveCount(0)
  await app.close()
})

test('offline is said once, and marks the features that need the internet', async () => {
  const { app, page } = await launch()
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    window.dispatchEvent(new Event('offline'))
  })
  await expect(notices(page)).toHaveCount(1)
  await expect(page.getByTestId('launcher-notice-offline')).toBeVisible()
  for (const key of ['shadowing', 'converse'])
    await expect(card(page, key)).toContainText('Needs internet')
  await expect(card(page, 'practice')).not.toContainText('Needs internet')
  await app.close()
})

for (const language of ['en', 'vi'] as const) {
  test(`every card is reachable at 960x600 in ${language}, accessibly`, async () => {
    const { app, page } = await launch()
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.setContentSize(960, 600),
    )
    if (language === 'vi') {
      await page.getByTestId('nav-settings').click()
      await page.getByTestId('language-switcher').click()
      await page.getByTestId('language-vi').click()
      await page.getByTestId('nav-home').click()
    }
    await expect(page.getByTestId('launcher-notice-missing')).toBeVisible()
    // Four columns at most, so the last row may sit below the fold: Home scrolls to it.
    for (const key of FEATURES) {
      await card(page, key).scrollIntoViewIfNeeded()
      await expect(card(page, key)).toBeInViewport({ ratio: 1 })
    }
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('#main-content div')].every(
          (e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).overflowX === 'visible',
        ),
      ),
    ).toBe(true)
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
      return r.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
    })
    expect(violations).toEqual([])
    await app.close()
  })
}
