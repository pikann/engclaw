import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { electron } from './electron'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * Speaking practice over a flashcard set (ENGC-277) on the real app with Chromium's fake
 * microphone and scripted analysis results: say each card, retry, see the full result, the weak
 * cards in the summary, and practise them again.
 */
const wav = resolve(__dirname, '../../../tests/golden/audio/bundled-developer.wav')
const golden = JSON.parse(
  readFileSync(resolve(__dirname, '../../../tests/golden/cases/bundled-developer.json'), 'utf8'),
).result

/** What the recognizer "hears" on each analysis, in order. */
async function launch(heard: string[]): Promise<ElectronApplication> {
  const app = await electron.launch({
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${mkdtempSync(join(tmpdir(), 'engclaw-e2e-'))}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${wav}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
  })
  await (await app.firstWindow()).waitForLoadState('load')
  await app.evaluate(
    ({ ipcMain }, { heard, golden }) => {
      const calls: { text: string; language?: string }[] = []
      ;(globalThis as unknown as { speakCalls: typeof calls }).speakCalls = calls
      ipcMain.removeHandler('inference:analyze')
      ipcMain.handle('inference:analyze', (_e, req: { text: string; language?: string }) => {
        const transcribe = heard[Math.min(calls.length, heard.length - 1)]!
        calls.push({ text: req.text, language: req.language })
        return {
          ok: true,
          value: {
            ...golden,
            score: 90,
            transcribe,
            feedback: { code: 'EXCELLENT', words: [] },
            differences: {
              ...golden.differences,
              errors: [],
              transcribe,
              feedback: { code: 'EXCELLENT', words: [] },
            },
          },
        }
      })
    },
    { heard, golden },
  )
  return app
}

async function say(page: Page): Promise<void> {
  await page.getByTestId('speak-record').click()
  await expect(page.getByTestId('speak-stop')).toBeVisible()
  await page.waitForTimeout(800)
  await page.getByTestId('speak-stop').click()
  await expect(page.getByTestId('speak-feedback')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('speak-record')).toBeEnabled()
}

type Api = {
  engclaw: {
    deck: {
      createSet(r: unknown): Promise<{ id: number }>
      addCard(r: unknown): Promise<unknown>
    }
  }
}

test('says each card of a set with the full result, then practises the weak cards again', async () => {
  const app = await launch(['dead lion', 'deadline', 'break the eyes', '面试', 'break the ice'])
  const page = await app.firstWindow()
  await page.evaluate(async () => {
    const { deck } = (window as unknown as Api).engclaw
    const set = await deck.createSet({ name: 'Interview' })
    for (const [text, kind, language, meaning] of [
      ['deadline', 'word', 'en', 'the time by which something must be done'],
      ['bonjour', 'word', 'fr', null],
      ['break the ice', 'idiom', 'en', null],
      ['面试', 'word', 'zh', 'interview'],
    ])
      await deck.addCard({ text, kind, language, meaning, ipa: null, setId: set.id })
  })

  await page.getByTestId('nav-flashcards').click()
  // "All cards" has the tab too.
  await expect(page.getByTestId('deck-tab-speak')).toBeVisible()
  await page
    .getByTestId('deck-sets')
    .getByRole('button', { name: /Interview/ })
    .click()
  await page.getByTestId('deck-tab-speak').click()
  await expect(page.getByTestId('set-speak-summary')).toHaveText('3 cards to practise')
  await expect(page.getByTestId('set-speak-skipped')).toHaveText(
    "1 card is left out: its language can't be checked yet.",
  )
  await expect(page.getByTestId('set-speak-card')).toHaveCount(3)
  await page.getByTestId('set-speak-start').click()

  // The game-style screen: the card on the left, the result on the right.
  await expect(page.getByTestId('speak-title')).toHaveText('Interview · Speak · card 1 of 3')
  await expect(page.getByTestId('nav-flashcards')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('speak-target')).toHaveText('deadline')
  await expect(page.getByTestId('speak-sidebar')).toContainText('Record yourself saying the card')
  await expect(page.getByTestId('speak-previous')).toBeDisabled()

  // A miss, then a retry: the full result shows the latest one.
  await say(page)
  await expect(page.getByTestId('speak-feedback').getByRole('status').first()).toHaveText(
    'Needs practice',
  )
  await expect(page.getByTestId('speak-details').getByTestId('result-card')).toBeVisible()
  await expect(page.getByTestId('speak-details').getByTestId('result-chips')).toBeVisible()
  await say(page)
  await expect(page.getByTestId('speak-feedback').getByRole('status').first()).toHaveText('Clear')
  await expect(page.getByTestId('speak-score')).toHaveText('Last attempt: 90')
  await expect(page.getByTestId('speak-log').getByRole('listitem')).toHaveCount(2)
  await expect(page.getByTestId('speak-dot').first()).toHaveAttribute('data-state', 'passed')

  await page.getByTestId('speak-next').click()
  await expect(page.getByTestId('speak-target')).toHaveText('break the ice')
  await expect(page.getByTestId('speak-feedback')).toHaveCount(0)
  await say(page)
  await expect(page.getByTestId('speak-feedback').getByRole('status').first()).toHaveText(
    'Needs practice',
  )

  await page.getByTestId('speak-next').click()
  await expect(page.getByTestId('speak-target')).toHaveText('面试')
  await expect(page.getByTestId('speak-target')).toHaveAttribute('lang', 'zh')
  await say(page)
  await expect(page.getByTestId('speak-feedback').getByRole('status').first()).toHaveText('Clear')

  // Going back shows a card's last result again; a dot opens its card.
  await page.getByTestId('speak-previous').click()
  await expect(page.getByTestId('speak-target')).toHaveText('break the ice')
  await expect(page.getByTestId('speak-feedback').getByRole('status').first()).toHaveText(
    'Needs practice',
  )
  await page.getByTestId('speak-dot').nth(2).click()
  await expect(page.getByTestId('speak-next')).toHaveText('Finish')
  await page.getByTestId('speak-next').click()

  await expect(page.getByTestId('speak-summary')).toBeVisible()
  await expect(page.getByTestId('speak-title')).toHaveText('Interview · Speak')
  await expect(page.getByTestId('speak-summary')).toContainText('Cards practised3/3')
  await expect(page.getByTestId('speak-summary-card')).toHaveText([
    /deadline\s*90/,
    /break the ice\s*90/,
    /面试\s*90/,
  ])
  await expect(page.getByTestId('speak-summary-card').nth(1)).toHaveAttribute('data-state', 'weak')
  await page.getByTestId('speak-again-weak').click()
  await expect(page.getByTestId('speak-title')).toHaveText('Interview · Speak · card 1 of 1')
  await expect(page.getByTestId('speak-target')).toHaveText('break the ice')
  await say(page)
  await expect(page.getByTestId('speak-feedback').getByRole('status').first()).toHaveText('Clear')
  await page.getByTestId('speak-next').click()
  await expect(page.getByTestId('speak-all-passed')).toBeVisible()

  // Back on the set's Speak tab.
  await page.getByTestId('speak-back').click()
  await expect(page.getByTestId('set-speak')).toBeVisible()

  const calls = await app.evaluate(
    () =>
      (globalThis as unknown as { speakCalls: { text: string; language?: string }[] }).speakCalls,
  )
  expect(calls).toEqual([
    { text: 'deadline', language: 'en' },
    { text: 'deadline', language: 'en' },
    { text: 'break the ice', language: 'en' },
    { text: '面试', language: 'zh' },
    { text: 'break the ice', language: 'en' },
  ])
  await app.close()
})
