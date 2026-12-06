import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { EngclawApi } from '@engclaw/ipc-contract'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mdict, mobi, starDict } from '../src/main/dictionary-import/fixtures'
import { seriousViolations } from './support/axe'
import { launchApp } from './support/launch'
import { buildPack } from './support/pack'

function fixtures() {
  const dir = mkdtempSync(join(tmpdir(), 'engclaw-dictionaries-'))
  const write = (name: string, data: Buffer) => {
    writeFileSync(join(dir, name), data)
    return join(dir, name)
  }
  for (const [name, data] of Object.entries(
    starDict({ name: 'My StarDict', entries: [['water', 'nước uống']] }),
  ))
    write(name, data)
  return {
    stardict: join(dir, 'tiny.ifo'),
    mdict: write(
      'my.mdx',
      mdict({ entries: [['water', '<b>nước</b>']], header: { Title: 'My MDict' } }),
    ),
    kindle: write('my.mobi', mobi({ title: 'My Kindle', entries: [['water', '<b>nước</b> lọc']] })),
    protected: write('locked.mobi', mobi({ entries: [['water', 'x']], encryption: 2 })),
    encrypted: write(
      'locked.mdx',
      mdict({ entries: [['water', 'x']], header: { Encrypted: '2' } }),
    ),
  }
}

const choose = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as never
  }, path)

test('dictionaries are imported, made default, reordered and deleted in Settings', async () => {
  const files = fixtures()
  const { app, page, userData } = await launchApp()
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-tab-dictionaries').click()
  const english = page.getByTestId('dictionaries-en')
  await expect(english.getByTestId('dictionary-builtin-en')).toBeVisible()
  await expect(english.getByRole('switch')).toBeDisabled()

  for (const [file, name] of [
    [files.stardict, 'My StarDict'],
    [files.mdict, 'My MDict'],
    [files.kindle, 'My Kindle'],
  ] as const) {
    await choose(app, file)
    await page.getByTestId('dictionary-import').click()
    await page.getByTestId('dictionary-import-confirm').click()
    await expect(english.getByRole('listitem').filter({ hasText: name })).toContainText('Default', {
      timeout: 30_000,
    })
  }
  await expect(english.getByRole('listitem')).toHaveCount(4)

  for (const file of [files.protected, files.encrypted]) {
    await choose(app, file)
    await page.getByTestId('dictionary-import').click()
    await expect(page.getByTestId('dictionary-import-error')).toContainText('DRM')
  }
  await expect(english.getByRole('listitem')).toHaveCount(4)

  // Switching off the default passes it to the next one in use.
  const kindle = english.getByRole('listitem').filter({ hasText: 'My Kindle' })
  await kindle.getByRole('switch').click()
  await expect(kindle).not.toContainText('Default')
  await expect(english.getByTestId('dictionary-builtin-en')).toContainText('Default')

  const stardict = english.getByRole('listitem').filter({ hasText: 'My StarDict' })
  await stardict.getByRole('button', { name: /default/i }).click()
  await expect(stardict).toContainText('Default')
  await english.getByRole('button', { name: 'Move My StarDict up' }).click()

  const looked = await page.evaluate(() =>
    (window as unknown as { engclaw: EngclawApi }).engclaw.dictionary.lookup({ word: 'water' }),
  )
  expect(looked.results[0]!.name).toBe('My StarDict')
  expect(looked.results.map((r) => r.name)).not.toContain('My Kindle')

  expect(await seriousViolations(page)).toEqual([])

  if (process.env['E2E_SHOTS']) {
    await page.setViewportSize({ width: 1100, height: 900 })
    await page.screenshot({ path: join(process.env['E2E_SHOTS'], 'dictionaries.png') })
  }

  await english.getByRole('button', { name: 'Delete: My StarDict' }).click()
  await page.getByTestId('dictionary-delete-confirm').click()
  await expect(english.getByRole('listitem')).toHaveCount(3)
  await app.close()

  // What was installed and chosen is there on the next launch.
  const again = await launchApp({ userData })
  const list = await again.page.evaluate(() =>
    (window as unknown as { engclaw: EngclawApi }).engclaw.dictionary.list({ language: 'en' }),
  )
  expect(list.map((d) => d.name).sort()).toEqual(['Engclaw English', 'My Kindle', 'My MDict'])
  expect(list.filter((d) => d.isDefault)).toHaveLength(1)
  await again.app.close()
})

test('a dropped file is imported, and cancelling the confirmation installs nothing', async () => {
  const files = fixtures()
  const { app, page } = await launchApp()
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-tab-dictionaries').click()
  await expect(page.getByTestId('dictionaries-en')).toBeVisible()

  // A real File with a path, as a drop from the file manager gives.
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.id = 'e2e-file'
    document.body.append(input)
  })
  await page.locator('#e2e-file').setInputFiles(files.kindle)
  const drop = () =>
    page.evaluate(() => {
      const data = new DataTransfer()
      data.items.add(document.querySelector<HTMLInputElement>('#e2e-file')!.files![0]!)
      document
        .querySelector('[data-testid="dictionary-drop"]')!
        .dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true }))
    })

  await drop()
  await expect(page.getByTestId('dictionary-import-confirm')).toBeVisible({ timeout: 30_000 })
  expect(await seriousViolations(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('dictionary-import-confirm')).toBeHidden()
  await expect(page.getByTestId('dictionaries-en').getByRole('listitem')).toHaveCount(1)

  await drop()
  await page.getByTestId('dictionary-import-confirm').click({ timeout: 30_000 })
  await expect(page.getByTestId('dictionaries-en').getByRole('listitem')).toHaveCount(2)
  await app.close()
})

test('the word page shows the default dictionary, switches, falls back and finds imported words', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'engclaw-wordpage-'))
  const file = join(dir, 'rich.mdx')
  writeFileSync(
    file,
    mdict({
      header: { Title: 'Rich' },
      entries: [
        [
          'water',
          '<b class="hw">nước uống</b> <a href="entry://zzyzxword">see also</a><img src="drop.png">',
        ],
        ['zzyzxword', '<i>chỉ có ở đây</i>'],
      ],
    }),
  )
  writeFileSync(
    join(dir, 'rich.mdd'),
    mdict({
      resources: true,
      entries: [
        [
          '\\drop.png',
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
            'base64',
          ),
        ],
        ['\\rich.css', Buffer.from('.hw { letter-spacing: 3px } :host { position: fixed }')],
      ],
    }),
  )

  const { app, page } = await launchApp()
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-tab-dictionaries').click()
  await choose(app, file)
  await page.getByTestId('dictionary-import').click()
  await page.getByTestId('dictionary-import-confirm').click({ timeout: 30_000 })
  await expect(page.getByTestId('dictionaries-en').getByRole('listitem')).toHaveCount(2)

  await page.getByTestId('nav-dictionary').click()
  const search = page.getByTestId('dictionary-search')
  await search.fill('water')
  await expect(page.getByTestId('dictionary-results').getByRole('option').first()).toHaveText(
    'water',
  )
  await search.press('Enter')
  const article = page.getByTestId('dictionary-article')
  await expect(article.locator('b.hw')).toHaveText('nước uống')
  await expect(article.locator('b.hw')).toHaveCSS('letter-spacing', '3px')
  await expect(article.locator('img')).toHaveAttribute('src', /^data:image\/png/)
  await expect(page.getByTestId('word-ipa').first()).toBeVisible()
  await expect(page.getByTestId('deck-toggle')).toBeVisible()
  await expect(page.getByTestId('ask-agent')).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])
  if (process.env['E2E_SHOTS']) {
    await page.setViewportSize({ width: 1200, height: 800 })
    await page.screenshot({ path: join(process.env['E2E_SHOTS'], 'word-page.png') })
  }

  // One joined control while the names fit; separate, whole buttons once they do not.
  const switcher = page.getByTestId('dictionary-switcher')
  const shapes = () =>
    switcher.getByRole('radio').evaluateAll((items) =>
      items.map((item) => {
        const s = getComputedStyle(item)
        const box = item.getBoundingClientRect()
        return {
          rounded: parseFloat(s.borderTopLeftRadius) > 0,
          leftBorder: parseFloat(s.borderLeftWidth) > 0,
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
        }
      }),
    )
  const shot = async (name: string) => {
    if (process.env['ENGCLAW_SHOTS'])
      await switcher.screenshot({ path: join(process.env['ENGCLAW_SHOTS'], `${name}.png`) })
  }
  const wide = await shapes()
  expect(wide[1]).toMatchObject({ rounded: false, leftBorder: false, top: wide[0]!.top })
  expect(Math.abs(wide[1]!.left - wide[0]!.right)).toBeLessThan(1)
  await shot('switcher-wide')
  await switcher.evaluate((el) => (el.parentElement!.style.width = '10rem'))
  await expect.poll(async () => (await shapes())[1]!.leftBorder).toBe(true)
  const narrow = await shapes()
  expect(narrow.every((s) => s.rounded && s.leftBorder)).toBe(true)
  expect(narrow[1]!.top - narrow[0]!.bottom).toBeGreaterThanOrEqual(4)
  await shot('switcher-narrow')
  await switcher.evaluate((el) => (el.parentElement!.style.width = ''))
  await expect.poll(async () => (await shapes())[1]!.leftBorder).toBe(false)

  // One action to the built-in dictionary, with its own page.
  await page
    .getByTestId('dictionary-switcher')
    .getByRole('radio', { name: 'Engclaw English' })
    .click()
  await expect(page.getByTestId('word-page')).toContainText('Definitions')
  await page.getByTestId('dictionary-switcher').getByRole('radio', { name: 'Rich' }).click()

  // A link inside the article leads to a word only this dictionary has.
  await article.getByRole('button', { name: 'see also' }).click()
  await expect(article.locator('i')).toHaveText('chỉ có ở đây')
  await search.fill('zzyzx')
  await expect(page.getByTestId('dictionary-results').getByRole('option').first()).toContainText(
    'Rich',
  )

  // A word the default lacks is answered by the next one, which is named.
  await search.fill('elephant')
  await expect(page.getByTestId('dictionary-results').getByRole('option').first()).toHaveText(
    'elephant',
  )
  await search.press('Enter')
  await expect(page.getByTestId('dictionary-fallback')).toContainText('Rich')
  await expect(page.getByTestId('word-page')).toContainText('Definitions')
  expect(errors).toEqual([])
  await app.close()
})

test('a pack is downloaded only when asked, works after, updates and can be removed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'engclaw-packs-'))
  let served = buildPack(dir, '1', 'nước (bản một)')
  const requests: string[] = []
  const server = createServer((req, res) => {
    requests.push(req.url!)
    res.end(served)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const catalog = (version: string) => {
    const path = join(dir, `catalog-${version}.json`)
    writeFileSync(
      path,
      JSON.stringify({
        models: [
          {
            id: 'pack-en-vi',
            name: 'English – Vietnamese',
            license: 'CC BY-SA 4.0',
            repo: 'owner/dictionaries',
            type: 'dataset',
            revision: version,
            dictionary: { learningLanguage: 'en', targetLanguage: 'vi', version, entries: 1 },
            files: [
              {
                path: 'packs/pack-en-vi.dict.sqlite',
                size: served.length,
                sha256: createHash('sha256').update(served).digest('hex'),
              },
            ],
          },
        ],
      }),
    )
    return path
  }
  const env = (version: string) => ({
    ENGCLAW_E2E_DICTIONARY_CATALOG: catalog(version),
    ENGCLAW_E2E_MODELS_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  })
  const settings = async (page: Page) => {
    await page.getByTestId('nav-settings').click()
    await page.getByTestId('settings-tab-dictionaries').click()
  }

  Object.assign(process.env, env('1'))
  const first = await launchApp()
  await settings(first.page)
  await first.page.getByTestId('more-dictionaries').click()
  const offer = first.page.getByTestId('offer-pack-en-vi')
  await expect(offer).toContainText('CC BY-SA 4.0')
  expect(requests).toEqual([])
  expect(await seriousViolations(first.page)).toEqual([])
  await offer.getByRole('button', { name: /Download/ }).click()
  await expect(first.page.getByTestId('dictionary-pack-en-vi')).toContainText('Downloaded')
  await expect(offer).toBeHidden()
  expect(requests).toEqual(['/datasets/owner/dictionaries/resolve/1/packs/pack-en-vi.dict.sqlite'])
  await first.app.close()

  served = buildPack(dir, '2', 'nước (bản hai)')
  Object.assign(process.env, env('2'))
  const second = await launchApp({ userData: first.userData })
  const meaning = () =>
    second.page.evaluate(async () => {
      const found = await (window as unknown as { engclaw: EngclawApi }).engclaw.dictionary.lookup({
        word: 'water',
      })
      return JSON.stringify(found.results.find((r) => r.dictionaryId === 'pack-en-vi')?.entries)
    })
  // Offline, the installed pack still answers.
  expect(await meaning()).toContain('bản một')
  await settings(second.page)
  await expect(second.page.getByTestId('update-pack-en-vi')).toBeVisible()
  await second.page.getByRole('button', { name: /Update:/ }).click()
  await expect(second.page.getByTestId('update-pack-en-vi')).toBeHidden()
  expect(await meaning()).toContain('bản hai')

  await second.page.getByRole('button', { name: 'Delete: English – Vietnamese' }).click()
  await second.page.getByTestId('dictionary-delete-confirm').click()
  await second.page.getByTestId('more-dictionaries').click()
  await expect(second.page.getByTestId('offer-pack-en-vi')).toBeVisible()
  await second.app.close()
  server.close()
  delete process.env['ENGCLAW_E2E_DICTIONARY_CATALOG']
  delete process.env['ENGCLAW_E2E_MODELS_URL']
})

test('setup offers the dictionaries, imports one as default and can be skipped', async () => {
  const files = fixtures()
  const saved = process.env['ENGCLAW_E2E_SKIP_ONBOARDING']
  process.env['ENGCLAW_E2E_SKIP_ONBOARDING'] = ''
  const { app, page } = await launchApp()
  process.env['ENGCLAW_E2E_SKIP_ONBOARDING'] = saved
  await page.getByTestId('onboarding-skip').click()
  await page.getByTestId('onboarding-skip').click()

  const list = page.getByTestId('onboarding-dictionaries')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await expect(list.getByRole('switch')).toBeDisabled()
  await expect(page.getByTestId('onboarding-continue')).toHaveText('Continue')
  expect(await seriousViolations(page)).toEqual([])

  await choose(app, files.stardict)
  await page.getByTestId('dictionary-import').click()
  await page.getByTestId('dictionary-import-confirm').click({ timeout: 30_000 })
  const imported = list.getByRole('listitem').filter({ hasText: 'My StarDict' })
  await expect(imported).toContainText('Default')
  await expect(list.getByRole('listitem')).toHaveCount(2)

  // Switching off the default hands it to the other; that one then cannot be switched off.
  await imported.getByRole('switch').click()
  const builtIn = list.getByTestId('dictionary-builtin-en')
  await expect(builtIn).toContainText('Default')
  await expect(builtIn.getByRole('switch')).toBeDisabled()

  if (process.env['E2E_SHOTS']) {
    await page.setViewportSize({ width: 960, height: 700 })
    await page.screenshot({ path: join(process.env['E2E_SHOTS'], 'setup-dictionaries.png') })
  }
  await page.getByTestId('onboarding-continue').click()
  // Quick access and the AI provider come before the summary.
  for (let step = 0; step < 2; step++) await page.getByTestId('onboarding-skip').click()
  await expect(page.getByTestId('onboarding-summary-dictionary')).toContainText('Engclaw English')
  await app.close()
})

test('setup in another language turns its pack on and keeps the built-in one as default', async () => {
  const saved = process.env['ENGCLAW_E2E_SKIP_ONBOARDING']
  process.env['ENGCLAW_E2E_SKIP_ONBOARDING'] = ''
  const { app, page } = await launchApp()
  process.env['ENGCLAW_E2E_SKIP_ONBOARDING'] = saved
  await page.getByTestId('onboarding-language-vi').click()
  // The switch is a round trip to the main process; the dictionary step reads it once.
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')
  await page.getByTestId('onboarding-continue').click()
  await page.getByTestId('onboarding-skip').click()

  const builtIn = page.getByTestId('dictionary-builtin-en')
  const pack = page.getByTestId('dictionary-pack-en-vi')
  await expect(pack.getByRole('switch')).toBeChecked()
  await expect(builtIn).toContainText('Mặc định')
  await expect(pack.getByRole('button', { name: /mặc định/i })).toBeVisible()
  if (process.env['E2E_SHOTS']) {
    await page.setViewportSize({ width: 960, height: 700 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(process.env['E2E_SHOTS'], 'setup-default.png') })
  }
  // Nothing is downloaded: the test skips.
  await app.close()
})
