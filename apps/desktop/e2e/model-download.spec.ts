import { expect, test, type ElectronApplication } from '@playwright/test'
import type { EngclawApi } from '@engclaw/ipc-contract'
import { electron } from './electron'
import { createHash } from 'node:crypto'
import {
  closeSync,
  existsSync,
  ftruncateSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  statfsSync,
  writeFileSync,
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * First-run model download with a stubbed catalog and a local server standing in for Hugging Face
 * (the app redirects its download requests there via ENGCLAW_E2E_* in unpackaged builds).
 */
const wav = resolve(__dirname, '../../../tests/golden/audio/bundled-developer.wav')
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex')

const ids = ['phone', 'stt-en', 'tts-ref'] as const
const files = new Map<string, Buffer>()
for (const id of ids) {
  files.set(`/stub/${id}/resolve/rev1/config.json`, Buffer.from(`{"id":"${id}"}`))
  files.set(`/stub/${id}/resolve/rev1/model.bin`, Buffer.alloc(100_000, id.length))
}
const catalog = {
  models: ids.map((id) => {
    const mine = [...files].filter(([url]) => url.startsWith(`/stub/${id}/`))
    return {
      id,
      name: `Stub ${id} model`,
      license: 'Apache-2.0',
      repo: `stub/${id}`,
      revision: 'rev1',
      files: mine.map(([url, body]) => ({
        path: url.split('/').pop(),
        size: body.length,
        sha256: sha(body),
      })),
    }
  }),
}

let server: Server
let base = ''
let failing = false
let slow = false
let requests = 0

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const body = files.get(req.url ?? '')
    if (!body) return void res.writeHead(404).end()
    requests++
    if (failing && req.url?.startsWith('/stub/stt-en/') && req.url.endsWith('model.bin')) {
      return void res.writeHead(500).end()
    }
    if (slow && req.url?.startsWith('/stub/stt-en/') && req.url.endsWith('model.bin')) {
      return void setTimeout(() => res.writeHead(200).end(body), 2_000)
    }
    const range = /^bytes=(\d+)-$/.exec(req.headers['range'] ?? '')
    const from = range ? Number(range[1]) : 0
    res.writeHead(range ? 206 : 200, { 'content-length': body.length - from })
    res.end(body.subarray(from))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
})
test.afterAll(() => server.close())

async function launch(
  userData: string,
  catalogFile: string,
  setupFlow = false,
): Promise<ElectronApplication> {
  return electron.launch({
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${userData}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${wav}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
    env: {
      ...process.env,
      ENGCLAW_E2E_CATALOG: catalogFile,
      // Requests for https://huggingface.co/<repo>/... go to <base>/<repo>/...
      ENGCLAW_E2E_MODELS_URL: base,
      ...(setupFlow ? { ENGCLAW_E2E_SKIP_ONBOARDING: '' } : {}),
    },
  })
}

function setup(): { userData: string; catalogFile: string } {
  const userData = mkdtempSync(join(tmpdir(), 'engclaw-e2e-'))
  const catalogFile = join(userData, 'catalog.json')
  writeFileSync(catalogFile, JSON.stringify(catalog))
  return { userData, catalogFile }
}

async function recordAndAnalyze(page: import('@playwright/test').Page): Promise<void> {
  await page.getByTestId('nav-practice').click()
  await page.getByTestId('practice-text').fill('Hello, I am a developer')
  await page.getByTestId('practice-record').click()
  await expect(page.getByTestId('practice-stop')).toBeVisible()
  await page.waitForTimeout(1500)
  await page.getByTestId('practice-stop').click()
}

test('analyze on a clean profile prompts to download, then resumes after a failure', async () => {
  const { userData, catalogFile } = setup()
  const app = await launch(userData, catalogFile)
  const page = await app.firstWindow()
  await recordAndAnalyze(page)

  const dialog = page.getByTestId('model-download-dialog')
  await expect(dialog).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('model-download-row-phone')).toContainText('Apache-2.0')
  await expect(page.getByTestId('model-download-summary')).toBeVisible()

  failing = true
  await page.getByTestId('model-download-start').click()
  await expect(page.getByTestId('model-download-error')).toBeVisible({ timeout: 30_000 })
  // The manager retries with back-off before giving up; once the server recovers, retry resumes.
  failing = false
  await page.getByTestId('model-download-retry').click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
  for (const id of ids)
    expect(existsSync(join(userData, 'models', id, 'rev1', 'model.bin'))).toBe(true)
  // The analysis ran again on its own (the stub models are not real, so it fails differently).
  await expect(page.getByTestId('practice-retry')).toBeVisible({ timeout: 30_000 })
  await app.close()
})

test('a custom folder is saved, receives the models and is found on the next launch', async () => {
  const { userData, catalogFile } = setup()
  const custom = mkdtempSync(join(tmpdir(), 'engclaw-models-'))
  const app = await launch(userData, catalogFile)
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as never
  }, custom)
  const page = await app.firstWindow()
  await recordAndAnalyze(page)

  await expect(page.getByTestId('model-download-dialog')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('model-download-advanced-toggle').click()
  await page.getByTestId('model-download-choose-folder').click()
  await expect(page.getByTestId('model-download-dir')).toHaveText(custom)
  await expect(page.getByTestId('model-download-moved')).toBeVisible()

  await page.getByTestId('model-download-start').click()
  await expect(page.getByTestId('model-download-dialog')).toBeHidden({ timeout: 30_000 })
  for (const id of ids) expect(existsSync(join(custom, id, 'rev1', 'model.bin'))).toBe(true)
  await app.close()

  // Next launch: the saved folder is used and the model is already there (no network needed).
  const again = await launch(userData, catalogFile)
  const p2 = await again.firstWindow()
  await p2.getByTestId('nav-settings').click()
  await p2.getByTestId('settings-tab-models').click()
  for (const id of ids)
    await expect(p2.getByTestId(`model-state-${id}`)).toContainText(/Ready|Sẵn sàng/)
  await again.close()
})

test('an unwritable folder is rejected with a clear error and not saved', async () => {
  const { userData, catalogFile } = setup()
  const app = await launch(userData, catalogFile)
  // A path under a regular file can never be created.
  await app.evaluate(
    ({ dialog }, bad) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [bad] })) as never
    },
    join(catalogFile, 'nope'),
  )
  const page = await app.firstWindow()
  await recordAndAnalyze(page)
  await expect(page.getByTestId('model-download-dialog')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('model-download-advanced-toggle').click()
  const before = await page.getByTestId('model-download-dir').innerText()
  await page.getByTestId('model-download-choose-folder').click()
  await expect(page.getByTestId('model-download-folder-error')).toBeVisible()
  await expect(page.getByTestId('model-download-dir')).toHaveText(before)
  await app.close()
})

test('a download started from Settings shows progress state without leaving the page', async () => {
  const { userData, catalogFile } = setup()
  slow = true
  const app = await launch(userData, catalogFile)
  const page = await app.firstWindow()
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-tab-models').click()
  await page.getByRole('button', { name: 'Download' }).nth(1).click()
  await page.getByTestId('model-consent').getByRole('button').last().click()
  await expect(page.getByTestId('model-state-stt-en')).toContainText(/Downloading|Đang tải/)
  await expect(page.getByTestId('model-state-stt-en')).toContainText(/Ready|Sẵn sàng/, {
    timeout: 30_000,
  })
  slow = false
  await app.close()
})

/** A retired model left on disk, as an earlier release installed it. */
function installRetired(userData: string, id: string, size: number): string {
  const folder = join(userData, 'models', id, 'old')
  mkdirSync(folder, { recursive: true })
  const file = openSync(join(folder, 'model.bin'), 'w')
  ftruncateSync(file, size) // sparse: it takes no real space
  closeSync(file)
  writeFileSync(
    join(folder, '.engclaw-model.json'),
    JSON.stringify({ id, files: [{ path: 'model.bin', size, sha256: '0'.repeat(64) }] }),
  )
  return join(userData, 'models', id)
}

/** The stub catalog's speech recognizer, now replacing a retired one. */
function replacingCatalog(userData: string, size?: number): string {
  const stt = catalog.models.find((m) => m.id === 'stt-en')!
  const files = stt.files.map((f, i) => (size && i === 0 ? { ...f, size } : f))
  const file = join(userData, 'catalog.json')
  writeFileSync(file, JSON.stringify({ models: [{ ...stt, files, replaces: ['asr-en'] }] }))
  return file
}

test('Settings replaces a retired model and deletes unused files on request', async () => {
  const { userData } = setup()
  const retired = installRetired(userData, 'asr-en', 5_000_000)
  const orphan = installRetired(userData, 'forgotten', 3_000_000)
  // The catalog knows nothing of "forgotten": only its own manifest says it is a model.
  const app = await launch(userData, replacingCatalog(userData))
  const page = await app.firstWindow()
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-tab-models').click()
  await expect(page.getByTestId('model-state-stt-en')).toHaveText('Update available')
  await expect(page.getByTestId('model-frees-stt-en')).toContainText('5')

  await page.getByTestId('models-unused-delete').click()
  await expect(page.getByTestId('models-unused')).toHaveCount(0)
  expect(existsSync(orphan)).toBe(false)
  expect(existsSync(retired)).toBe(true)

  await page.getByRole('button', { name: 'Update', exact: true }).click()
  await page.getByTestId('model-consent').getByRole('button', { name: 'Download' }).click()
  await expect(page.getByTestId('model-state-stt-en')).toContainText('Ready', { timeout: 30_000 })
  expect(existsSync(retired)).toBe(false)
  await app.close()
})

test('someone upgrading replaces a retired model in setup and keeps their data', async () => {
  const { userData } = setup()
  const catalogFile = replacingCatalog(userData)
  const first = await launch(userData, catalogFile)
  const page = await first.firstWindow()
  // A used profile that has never seen setup, as an earlier release leaves it.
  await page.evaluate(async () => {
    const api = (window as unknown as { engclaw: EngclawApi }).engclaw
    await api.history.save({
      mode: 'sentence',
      text: 'Kept across the upgrade',
      language: 'en',
      score: 80,
      errors: [],
    })
    await api.deck.add({ words: ['water'] })
    await api.app.updateSettings({ onboarding: { flow: 'upgrade', done: false, step: null } })
  })
  await first.close()
  const retired = installRetired(userData, 'asr-en', 5_000_000)

  const app = await launch(userData, catalogFile, true)
  const setupPage = await app.firstWindow()
  await expect(setupPage.locator('[data-testid^="onboarding-step-"]')).toHaveCount(1)
  await expect(setupPage.getByTestId('onboarding-download')).toContainText('Update')
  expect(existsSync(retired)).toBe(true)
  await setupPage.getByTestId('onboarding-download').click()
  await expect(setupPage.getByText('Speech models are ready on this device.')).toBeVisible({
    timeout: 30_000,
  })
  expect(existsSync(retired)).toBe(false)
  const kept = await setupPage.evaluate(async () => {
    const api = (window as unknown as { engclaw: EngclawApi }).engclaw
    return {
      history: (await api.history.list({})).attempts.map((a) => a.text),
      deck: await api.deck.has({ words: ['water'] }),
    }
  })
  expect(kept).toEqual({ history: ['Kept across the upgrade'], deck: ['water'] })
  await app.close()
})

test('without room for old and new files, the old ones go only when the user asks', async () => {
  test.skip(process.platform === 'win32', 'needs a sparse file to stand in for a large model')
  const { userData } = setup()
  const { bavail, bsize } = statfsSync(userData)
  const free = bavail * bsize
  // Too big for the disk as it is, but not once the (sparse) old model is counted as freed.
  const retired = installRetired(userData, 'asr-en', free)
  const app = await launch(userData, replacingCatalog(userData, free + 2_000_000_000))
  const page = await app.firstWindow()
  await page.getByTestId('launcher-download').click()
  await expect(page.getByTestId('model-download-low-disk-update')).toBeVisible()
  await expect(page.getByTestId('model-download-start')).toHaveCount(0)
  await page.waitForTimeout(500)
  expect(existsSync(retired)).toBe(true)

  await page.getByTestId('model-download-remove-old').click()
  // The sparse file freed nothing real, so the download that follows still has no room.
  await expect(page.getByTestId('model-download-error')).toContainText('disk space')
  expect(existsSync(retired)).toBe(false)
  await app.close()
})

/** First-run setup, opened on the speech model step. */
async function openModelStep(userData: string, catalogFile: string) {
  const app = await launch(userData, catalogFile, true)
  const page = await app.firstWindow()
  await page.getByTestId('onboarding-continue').click()
  await expect(page.getByTestId('onboarding-model-phone')).toBeVisible()
  return { app, page }
}

const installed = (userData: string, id: string) =>
  existsSync(join(userData, 'models', id, 'rev1', 'model.bin'))

test('setup downloads only when asked, pauses, resumes and carries on in the background', async () => {
  const { userData, catalogFile } = setup()
  requests = 0
  slow = true
  const { app, page } = await openModelStep(userData, catalogFile)
  try {
    for (const id of ids)
      await expect(page.getByTestId(`onboarding-model-${id}`)).toContainText('Not downloaded')
    await expect(page.getByTestId('onboarding-models-dir')).toContainText('models')
    await page.waitForTimeout(500)
    expect(requests).toBe(0)

    await page.getByTestId('onboarding-download').click()
    // The second model is slow, so the run is still going.
    await expect(page.getByTestId('onboarding-model-phone')).toContainText('Installed')
    await page.getByTestId('onboarding-pause').click()
    await expect(page.getByTestId('onboarding-resume')).toBeVisible()
    await page.getByTestId('onboarding-resume').click()
    await expect(page.getByTestId('onboarding-pause')).toBeVisible()

    await page.getByTestId('onboarding-continue').click()
    // Dictionaries, quick access and the AI provider come before the summary.
    for (let step = 0; step < 3; step++) await page.getByTestId('onboarding-skip').click()
    await expect(page.getByTestId('onboarding-summary-models')).toContainText('background')
    await expect(page.getByTestId('onboarding-summary-progress')).toBeVisible()
    await page.getByTestId('onboarding-home').click()
    await expect(page.getByTestId('home')).toBeVisible()
    await expect.poll(() => installed(userData, 'tts-ref'), { timeout: 30_000 }).toBe(true)
    expect(installed(userData, 'stt-en')).toBe(true)
  } finally {
    slow = false
    await app.close()
  }
})

test('setup retries a failed download', async () => {
  const { userData, catalogFile } = setup()
  failing = true
  const { app, page } = await openModelStep(userData, catalogFile)
  try {
    await page.getByTestId('onboarding-download').click()
    await expect(page.getByTestId('onboarding-error')).toBeVisible({ timeout: 30_000 })
    failing = false
    await page.getByTestId('onboarding-retry').click()
    await expect(page.getByText('Speech models are ready on this device.')).toBeVisible({
      timeout: 30_000,
    })
    for (const id of ids) expect(installed(userData, id)).toBe(true)
  } finally {
    failing = false
    await app.close()
  }
})

test('cancel in setup removes the partial files and offers the download again', async () => {
  const { userData, catalogFile } = setup()
  slow = true
  const { app, page } = await openModelStep(userData, catalogFile)
  try {
    await page.getByTestId('onboarding-download').click()
    await expect(page.getByTestId('onboarding-model-phone')).toContainText('Installed')
    await page.getByTestId('onboarding-cancel').click()
    await expect(page.getByTestId('onboarding-download')).toBeVisible()
    expect(existsSync(join(userData, 'models', 'stt-en', 'rev1.partial'))).toBe(false)
    expect(installed(userData, 'phone')).toBe(true)
  } finally {
    slow = false
    await app.close()
  }
})

test('switching the learning language offers its models without downloading them', async () => {
  const { userData, catalogFile } = setup()
  const mandarin = { ...catalog.models[0]!, id: 'asr-zh', name: 'Stub Mandarin model' }
  writeFileSync(catalogFile, JSON.stringify({ models: [...catalog.models, mandarin] }))
  requests = 0
  const app = await launch(userData, catalogFile)
  const page = await app.firstWindow()
  try {
    await expect(page.getByTestId('home')).toBeVisible()
    // Home has its own notice; the banner is for the other pages.
    await page.getByTestId('nav-practice').click()
    await expect(page.getByTestId('language-models-offer')).toHaveCount(0)
    await page.getByTestId('learning-language').click()
    await page.getByRole('option', { name: 'Chinese (China)', exact: true }).click()
    const offer = page.getByTestId('language-models-offer')
    await expect(offer).toContainText('Chinese (China)')
    await page.getByTestId('language-models-offer-download').click()
    await expect(page.getByTestId('model-download-row-asr-zh')).toBeVisible()
    await expect(page.getByTestId('model-download-row-phone')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await offer.getByRole('button', { name: 'Not now' }).click()
    await expect(offer).toHaveCount(0)
    expect(requests).toBe(0)
  } finally {
    await app.close()
  }
})

test('in Settings, an update that still has no room after the old files went says so', async () => {
  test.skip(process.platform === 'win32', 'needs a sparse file to stand in for a large model')
  const { userData } = setup()
  const { bavail, bsize } = statfsSync(userData)
  const free = bavail * bsize
  const retired = installRetired(userData, 'asr-en', free)
  const app = await launch(userData, replacingCatalog(userData, free + 2_000_000_000))
  const page = await app.firstWindow()
  try {
    await page.getByTestId('nav-settings').click()
    await page.getByTestId('settings-tab-models').click()
    await page.getByRole('button', { name: 'Update', exact: true }).click()
    await page.getByTestId('model-consent').getByRole('button', { name: 'Download' }).click()
    const offer = page.getByTestId('model-low-disk-update-stt-en')
    await expect(offer).toBeVisible()
    expect(existsSync(retired)).toBe(true)

    await offer.getByRole('button', { name: 'Remove old models and update' }).click()
    // The sparse file freed nothing real: the answer is the error, not the same offer again.
    await expect(page.getByTestId('model-state-stt-en')).toHaveText('Not downloaded')
    await expect(page.getByText('Not enough free disk space')).toBeVisible()
    await expect(offer).toHaveCount(0)
    expect(existsSync(retired)).toBe(false)
  } finally {
    await app.close()
  }
})

test('the download prompt follows a download that Settings finishes while it is open', async () => {
  const { userData, catalogFile } = setup()
  slow = true
  const app = await launch(userData, catalogFile)
  const page = await app.firstWindow()
  try {
    await page.getByTestId('launcher-download').click()
    await expect(page.getByTestId('model-download-start')).toBeEnabled()
    // What Settings does: download the models without going through the prompt.
    await page.evaluate(() => {
      const api = (window as unknown as { engclaw: EngclawApi }).engclaw
      return Promise.all(['phone', 'stt-en', 'tts-ref'].map((id) => api.models.download({ id })))
    })
    // Everything is installed, so the prompt has nothing left to ask and closes itself.
    await expect(page.getByTestId('model-download-dialog')).toHaveCount(0, { timeout: 30_000 })
    await expect(page.getByTestId('launcher-notice-missing')).toHaveCount(0)
  } finally {
    slow = false
    await app.close()
  }
})
