import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { electron } from './electron'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

// ENGC-279: share a flashcard set as a CSV file, and import one.

const launch = () =>
  electron.launch({
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${mkdtempSync(join(tmpdir(), 'engclaw-e2e-'))}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
  })

async function addWord(page: Page, word: string) {
  await page.getByTestId('nav-dictionary').click()
  await page.getByTestId('dictionary-search').fill(word)
  await page
    .getByTestId('dictionary-results')
    .getByRole('option', { name: word, exact: true })
    .click()
  await page.getByTestId('word-page').getByTestId('deck-toggle').click()
  await expect(page.getByTestId('word-page').getByTestId('deck-toggle')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
}

const saveTo = (app: ElectronApplication, filePath: string) =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (() => Promise.resolve({ canceled: false, filePath })) as never
  }, filePath)

const openFrom = (app: ElectronApplication, filePath: string) =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = (() =>
      Promise.resolve({ canceled: false, filePaths: [filePath] })) as never
  }, filePath)

const setButton = (page: Page, name: string) =>
  page.getByTestId('deck-sets').getByRole('button', { name: new RegExp(`^${name}`) })

test('a set exported to CSV imports back as a new set, and a hand-made file imports', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'engclaw-e2e-'))
  const app = await launch()
  const page = await app.firstWindow()
  await addWord(page, 'accelerate')
  await page.getByTestId('nav-flashcards').click()

  // Export "My words".
  const exported = join(dir, 'My words.csv')
  await saveTo(app, exported)
  await setButton(page, 'My words').click()
  await page.getByTestId('deck-set-export').click()
  await expect(page.getByTestId('deck-share-notice')).toContainText('Exported 1 card')
  const csv = readFileSync(exported, 'utf8')
  expect(csv.startsWith('﻿text,kind,language,meaning')).toBe(true)
  expect(csv).toContain('accelerate,word,en,')

  // Import it back: the name is taken, so it is numbered; the card is already in the deck.
  await openFrom(app, exported)
  await page.getByTestId('deck-set-import').click()
  const dialog = page.getByTestId('deck-import-dialog')
  await expect(page.getByTestId('deck-import-name')).toHaveValue('My words')
  await expect(dialog.getByTestId('deck-import-summary')).toContainText('1 already in your cards')
  await page.getByTestId('deck-import-save').click()
  await expect(setButton(page, 'My words \\(2\\)')).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId('deck-share-notice')).toContainText('1 was already in your cards.')

  // A file made by hand in a spreadsheet: only some columns, one bad row.
  const handMade = join(dir, 'Job interview.csv')
  writeFileSync(handMade, 'Text;Kind\r\nbreak the ice;idiom\r\naccelerate;word\r\nhi;noun\r\n')
  await openFrom(app, handMade)
  await page.getByTestId('deck-set-import').click()
  await expect(page.getByTestId('deck-import-name')).toHaveValue('Job interview')
  await expect(dialog.getByTestId('deck-import-summary')).toContainText('2 cards in this file')
  await expect(dialog.getByTestId('deck-import-summary')).toContainText('1 new card')
  await expect(dialog.getByTestId('deck-import-skipped')).toContainText(
    'Row 4: kind must be word, phrase or idiom',
  )
  await page.getByTestId('deck-import-save').click()
  await expect(page.getByTestId('deck-share-notice')).toContainText(
    'Imported 2 cards into “Job interview”.',
  )
  await page.getByTestId('deck-tab-cards').click()
  await expect(page.getByTestId('deck-cards-list')).toContainText('break the ice')
  await expect(page.getByTestId('deck-cards-list')).toContainText('accelerate')

  // A file without a text column is refused and nothing is saved.
  const broken = join(dir, 'broken.csv')
  writeFileSync(broken, 'word,meaning\nhello,hi\n')
  await openFrom(app, broken)
  await page.getByTestId('deck-set-import').click()
  await expect(page.getByTestId('deck-share-notice')).toContainText('no “text” column')
  await expect(page.getByTestId('deck-import-dialog')).toHaveCount(0)

  // Every row is invalid: the preview says why for each, and Import stays off.
  const allBad = join(dir, 'all bad.csv')
  writeFileSync(allBad, 'text,kind\nhello,noun\nhi,verb\n')
  await openFrom(app, allBad)
  await page.getByTestId('deck-set-import').click()
  await expect(page.getByTestId('deck-import-none')).toBeVisible()
  await expect(page.getByTestId('deck-import-skipped')).toContainText('Row 2: kind must be')
  await expect(page.getByTestId('deck-import-save')).toBeDisabled()
  await app.close()
})
