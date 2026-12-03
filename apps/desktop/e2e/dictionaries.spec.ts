import { expect, test, type ElectronApplication } from '@playwright/test'
import type { EngclawApi } from '@engclaw/ipc-contract'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mdict, mobi, starDict } from '../src/main/dictionary-import/fixtures'
import { seriousViolations } from './support/axe'
import { launchApp } from './support/launch'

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
