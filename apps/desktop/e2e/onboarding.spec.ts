import { expect, test, type Page } from '@playwright/test'
import axe from 'axe-core'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EngclawApi } from '@engclaw/ipc-contract'
import { electron } from './electron'

const profile = () => mkdtempSync(join(tmpdir(), 'engclaw-e2e-'))

/** Starts the app with first-run setup on, unlike every other spec. */
async function launch(userData: string, skip = false, extra: Record<string, string> = {}) {
  const app = await electron.launch({
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${userData}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
    env: {
      ...(process.env as Record<string, string>),
      ENGCLAW_E2E_SKIP_ONBOARDING: skip ? '1' : '',
      ...extra,
    },
  })
  const page = await app.firstWindow()
  return { app, page }
}

const saved = (page: Page) =>
  page.evaluate(
    async () =>
      (await (window as unknown as { engclaw: EngclawApi }).engclaw.app.getSettings()).onboarding,
  )

async function serious(page: Page) {
  // A hidden window freezes colour transitions half-way (see the screens specs).
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = '*, *::before, *::after { transition: none !important }'
    document.head.append(style)
  })
  await page.evaluate(axe.source)
  return page.evaluate(async () => {
    const r = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
    })
    return r.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
  })
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 })

test('a fresh install opens setup, resumes at the same step and does not return', async () => {
  const userData = profile()
  let run = await launch(userData)
  let { page } = run
  await expect(heading(page)).toHaveText('Choose your languages')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByTestId('onboarding-step-languages')).toHaveAttribute(
    'aria-current',
    'step',
  )
  await expect(page.getByTestId('onboarding-back')).toHaveCount(0)
  expect(await serious(page)).toEqual([])

  // By keyboard: skip to the next step, whose heading takes the focus.
  await page.getByTestId('onboarding-skip').press('Enter')
  await expect(heading(page)).toHaveText('Download the speech models')
  await expect(heading(page)).toBeFocused()
  expect(await serious(page)).toEqual([])
  await expect.poll(() => saved(page)).toEqual({ flow: 'new', done: false, step: 'models' })
  await run.app.close()

  run = await launch(userData)
  page = run.page
  await expect(heading(page)).toHaveText('Download the speech models')
  await page.getByTestId('onboarding-back').click()
  await expect(heading(page)).toHaveText('Choose your languages')
  await page.getByTestId('onboarding-continue').click()

  // The models are listed and wait for the user to agree (downloads: model-download.spec.ts).
  await expect(page.getByTestId('onboarding-model-phone')).toContainText('Apache-2.0')
  await expect(page.getByTestId('onboarding-download')).toBeEnabled()
  await expect(page.getByTestId('onboarding-progress')).toHaveCount(0)
  await page.getByTestId('onboarding-skip').click()

  // Skipping the dictionaries leaves the built-in one as the default.
  await expect(heading(page)).toHaveText('Set up your dictionaries')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByTestId('dictionary-builtin-en')).toContainText('Default')
  expect(await serious(page)).toEqual([])
  await page.getByTestId('onboarding-skip').click()

  // Quick access and the AI provider are set up here too, and both can be skipped.
  await expect(heading(page)).toHaveText('Set up quick access')
  await expect(page.getByTestId('quick-access')).toBeVisible()
  expect(await serious(page)).toEqual([])
  await page.getByTestId('onboarding-skip').click()
  await expect(heading(page)).toHaveText('Connect an AI provider')
  await expect(page.getByTestId('llm-provider-panel')).toBeVisible()
  // Continue saves the form itself, so there is no separate Save button here.
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  // A half-filled form keeps the step open and points at the missing field.
  await page.getByLabel('Base URL').fill('http://localhost:11434/v1')
  await page.getByTestId('onboarding-continue').click()
  await expect(page.getByLabel('Model')).toBeFocused()
  await expect(page.getByText('Fill in this field, or skip this step.')).toBeVisible()
  expect(await serious(page)).toEqual([])
  await page.getByTestId('onboarding-skip').click()

  await expect(heading(page)).toHaveText('You are all set')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByTestId('onboarding-summary-models')).toContainText('Not downloaded')
  expect(await serious(page)).toEqual([])
  await page.getByTestId('onboarding-home').click()
  await expect(page.getByTestId('home')).toBeVisible()
  await run.app.close()

  run = await launch(userData)
  await expect(run.page.getByTestId('home')).toBeVisible()
  await expect(run.page.getByTestId('onboarding')).toHaveCount(0)
  // A feature still asks for its models.
  await run.page.getByTestId('launcher-download').click()
  await expect(run.page.getByTestId('model-download-dialog')).toBeVisible()
  await run.app.close()
})

test('Continue on the AI provider step saves what was entered', async () => {
  const run = await launch(profile())
  const { page } = run
  await expect(heading(page)).toHaveText('Choose your languages')
  await page.getByTestId('onboarding-continue').click()
  // Models, dictionaries and quick access.
  for (let step = 0; step < 3; step++) await page.getByTestId('onboarding-skip').click()
  await expect(heading(page)).toHaveText('Connect an AI provider')

  // No API key, so this needs no OS keychain.
  await page.getByLabel('Base URL').fill('http://localhost:11434/v1')
  await page.getByLabel('Model').fill('llama3')
  await page.getByTestId('onboarding-continue').click()

  await expect(heading(page)).toHaveText('You are all set')
  const status = await page.evaluate(() =>
    (window as unknown as { engclaw: EngclawApi }).engclaw.llm.status(),
  )
  expect(status).toMatchObject({
    kind: 'openai-compatible',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3',
  })
  await run.app.close()
})

const menuLabels = (run: Awaited<ReturnType<typeof launch>>) =>
  run.app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.map((i) => i.label))

test('the languages chosen in setup apply at once and drive the models step', async () => {
  const run = await launch(profile())
  const { page } = run
  await expect(heading(page)).toHaveText('Choose your languages')
  // Preselected: whatever the app matched from the system's preferred languages.
  const preselected = await page.evaluate(() =>
    (window as unknown as { engclaw: EngclawApi }).engclaw.settings.getLanguage(),
  )
  await expect(page.getByTestId(`onboarding-language-${preselected}`)).toHaveAttribute(
    'data-state',
    'on',
  )
  await expect(page.getByTestId(`onboarding-language-${preselected}`)).toBeInViewport()
  await expect(page.getByTestId('onboarding-learn-zh')).toContainText('English only')
  expect(await serious(page)).toEqual([])

  await page.getByTestId('onboarding-search').fill('vietnam')
  await page.getByTestId('onboarding-language-vi').click()
  await expect(heading(page)).toHaveText('Chọn ngôn ngữ')
  await expect.poll(() => menuLabels(run)).toContain('Tệp')

  await page.getByTestId('onboarding-learn-zh').click()
  await expect(page.getByTestId('onboarding-learn-zh')).toHaveAttribute('data-state', 'on')
  await page.getByTestId('onboarding-continue').click()
  // Mandarin has its own recognition model and needs neither English transcription nor Kokoro.
  await expect(page.getByTestId('onboarding-model-asr-zh')).toBeVisible()
  await expect(page.getByTestId('onboarding-model-stt-en')).toHaveCount(0)
  await page.getByTestId('onboarding-skip').click()
  await expect(page.getByTestId('dictionary-cc-cedict')).toBeVisible()
  for (let step = 0; step < 3; step++) await page.getByTestId('onboarding-skip').click()
  await expect(page.getByTestId('onboarding-summary-learn')).toContainText('Tiếng Trung')
  await run.app.close()
})

test('the pronunciation guide and translations follow the app language chosen in setup', async () => {
  const run = await launch(profile())
  const { page } = run
  await page.getByTestId('onboarding-language-vi').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')
  const settings = await page.evaluate(() =>
    (window as unknown as { engclaw: EngclawApi }).engclaw.app.getSettings(),
  )
  // Neither has a value of its own until the user picks one: both read the app language.
  expect(settings.pronunciationGuideLanguage).toBe('auto')
  await run.app.close()
})

/** A profile that has been used: the database exists, but has no setup state. */
async function usedProfile() {
  const userData = profile()
  const first = await launch(userData, true)
  await expect(first.page.getByTestId('home')).toBeVisible()
  await first.page.evaluate(() =>
    (window as unknown as { engclaw: EngclawApi }).engclaw.app.deleteAllData(),
  )
  await first.app.close()
  return userData
}

test('someone upgrading with nothing to do goes straight to Home', async () => {
  const run = await launch(await usedProfile())
  await expect(run.page.getByTestId('home')).toBeVisible()
  await expect.poll(() => saved(run.page)).toEqual({ flow: 'upgrade', done: true, step: null })
  await run.app.close()
})

test('someone upgrading with an outdated model sees only that step, and can dismiss it', async () => {
  const userData = await usedProfile()
  const file = { path: 'model.onnx', size: 4 }
  const sha256 = '0'.repeat(64)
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
          revision: 'new',
          files: [{ ...file, sha256 }],
        },
      ],
    }),
  )
  const old = join(userData, 'models', 'tts-ref', 'old')
  mkdirSync(old, { recursive: true })
  writeFileSync(join(old, file.path), 'stub')
  writeFileSync(join(old, '.engclaw-model.json'), JSON.stringify({ files: [{ ...file, sha256 }] }))
  const env = { ENGCLAW_E2E_CATALOG: catalog }

  const run = await launch(userData, false, env)
  const { page } = run
  await expect(heading(page)).toHaveText('Update your speech models')
  await expect(page.locator('[data-testid^="onboarding-step-"]')).toHaveCount(1)
  await expect(page.getByTestId('onboarding-download')).toContainText('Update')
  await expect(page.getByTestId('onboarding-back')).toHaveCount(0)
  expect(await serious(page)).toEqual([])
  await expect(page.getByTestId('onboarding-skip')).toHaveText('Not now')
  await page.getByTestId('onboarding-skip').click()
  await expect(page.getByTestId('home')).toBeVisible()
  await run.app.close()

  const again = await launch(userData, false, env)
  await expect(again.page.getByTestId('home')).toBeVisible()
  await expect(again.page.getByTestId('onboarding')).toHaveCount(0)
  await again.app.close()
})

test('Settings runs setup again', async () => {
  const run = await launch(profile(), true)
  const { page } = run
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('setting-run-setup').click()
  await expect(heading(page)).toHaveText('Choose your languages')
  for (let step = 0; step < 5; step++) await page.getByTestId('onboarding-skip').click()
  await page.getByTestId('onboarding-home').click()
  await expect(page.getByTestId('home')).toBeVisible()
  await run.app.close()
})

test('with the Engclaw cloud configured, the optional account step follows quick access', async () => {
  const cloud = {
    ENGCLAW_CLIENT_ID: 'e2eclientid0123456789',
    ENGCLAW_USER_POOL_ID: 'ap-southeast-1_e2e',
    ENGCLAW_AUTH_BASE: 'https://auth.example.test',
    ENGCLAW_API_BASE: 'https://api.example.test/v1',
  }
  const userData = profile()
  const run = await launch(userData, false, cloud)
  const { page } = run
  await expect(heading(page)).toHaveText('Choose your languages')
  await page.getByTestId('onboarding-continue').click()
  await expect(heading(page)).toHaveText('Download the speech models')
  await page.getByTestId('onboarding-skip').click()
  await expect(heading(page)).toHaveText('Set up your dictionaries')
  await page.getByTestId('onboarding-skip').click()
  await expect(heading(page)).toHaveText('Set up quick access')
  await page.getByTestId('onboarding-skip').click()

  await expect(heading(page)).toHaveText('Sign in to sync your data')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByTestId('onboarding-step-account')).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('account-form')).toBeVisible()
  expect(await serious(page)).toEqual([])
  await expect.poll(() => saved(page)).toEqual({ flow: 'new', done: false, step: 'account' })

  // Skipping loses nothing: the AI provider comes next and Back returns here.
  await page.getByTestId('onboarding-skip').click()
  await expect(heading(page)).toHaveText('Connect an AI provider')
  await page.getByTestId('onboarding-back').click()
  await expect(heading(page)).toHaveText('Sign in to sync your data')
  await run.app.close()
})
