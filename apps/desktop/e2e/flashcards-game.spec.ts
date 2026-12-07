import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { electron } from './electron'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * Plays a flashcard set's pronunciation game (ENGC-275) on the real app with Chromium's fake
 * microphone and scripted scores, as the main game's e2e does.
 */
const wav = resolve(__dirname, '../../../tests/golden/audio/bundled-developer.wav')
const golden = JSON.parse(
  readFileSync(resolve(__dirname, '../../../tests/golden/cases/bundled-developer.json'), 'utf8'),
).result

type Script = { score: number; flagged?: boolean }[]

async function launch(script: Script): Promise<ElectronApplication> {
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
    ({ ipcMain }, { script, golden }) => {
      let i = 0
      ipcMain.removeHandler('inference:analyze')
      ipcMain.handle('inference:analyze', () => {
        const s = script[Math.min(i++, script.length - 1)]!
        const errors = s.flagged
          ? [
              {
                position: 0,
                word: 'you',
                expected: 'ju',
                actual: 'ʃu',
                actual_word: 'shoe',
                phone_distance: 1,
                confidence: 0.9,
                phones: [],
              },
            ]
          : []
        return {
          ok: true,
          value: {
            ...golden,
            score: s.score,
            feedback: { code: 'EXCELLENT', words: [] },
            differences: {
              ...golden.differences,
              errors,
              feedback: { code: 'EXCELLENT', words: [] },
            },
          },
        }
      })
    },
    { script, golden },
  )
  return app
}

async function attempt(page: Page): Promise<void> {
  await page.getByTestId('game-record').click()
  await expect(page.getByTestId('game-stop')).toBeVisible()
  await page.waitForTimeout(800)
  await page.getByTestId('game-stop').click()
  await expect(page.getByTestId('game-feedback')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('game-record')).toBeEnabled()
}

async function finalAttempt(page: Page): Promise<void> {
  await page.getByTestId('game-record').click()
  await expect(page.getByTestId('game-stop')).toBeVisible()
  await page.waitForTimeout(800)
  await page.getByTestId('game-stop').click()
}

type Deck = {
  createSet(r: unknown): Promise<{ id: number }>
  addCard(r: unknown): Promise<{ card: { id: number } }>
  cards(r: unknown): Promise<{ id: number; text: string; repetitions: number }[]>
}
type Api = {
  engclaw: {
    deck: Deck
    app: { updateSettings(r: unknown): Promise<unknown> }
    history: { list(): Promise<{ attempts: { setId?: number }[] }> }
  }
}

test('plays a set card to a pass, records stars per set, counts it as a review when asked', async () => {
  const app = await launch([{ score: 90 }])
  const page = await app.firstWindow()
  const setId = await page.evaluate(async () => {
    const { deck, app } = (window as unknown as Api).engclaw
    await app.updateSettings({ gamePassReviews: true })
    const set = await deck.createSet({ name: 'Interview' })
    for (const [text, kind, ipa] of [
      ['walk me through', 'phrase', 'wɔk mi θɹu'],
      ['deadline', 'word', 'dɛdlaɪn'],
    ])
      await deck.addCard({
        text,
        kind,
        language: 'en',
        ipa,
        meaning: `meaning of ${text}`,
        examples: [{ text: `Please ${text}.`, translation: null, source: 'user' }],
        setId: set.id,
      })
    // A Mandarin set: no game yet.
    const zh = await deck.createSet({ name: 'Chinese' })
    await deck.addCard({ text: '面试', kind: 'word', language: 'zh', setId: zh.id })
    return set.id
  })

  await page.getByTestId('nav-flashcards').click()
  await page
    .getByTestId('deck-sets')
    .getByRole('button', { name: /Chinese/ })
    .click()
  await page.getByTestId('deck-tab-play').click()
  await expect(page.getByTestId('set-play-unavailable')).toContainText('only available for English')

  await page
    .getByTestId('deck-sets')
    .getByRole('button', { name: /Interview/ })
    .click()
  await page.getByTestId('deck-tab-play').click()
  await expect(page.getByTestId('set-play-summary')).toContainText('0 of 2')
  await page.getByTestId('set-play-start').click()

  // The main game's run screen, with the card as its target, under the Flashcards entry.
  await expect(page.getByTestId('game-chapter')).toBeVisible()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Interview · card 1 of 2')
  await expect(page.getByTestId('game-target')).toHaveText('walk me through')
  await expect(page.getByTestId('nav-flashcards')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('example-play').first()).toBeVisible()
  await expect(page.getByTestId('add-card')).toHaveCount(0)
  for (let i = 0; i < 4; i++) await attempt(page)
  await finalAttempt(page)
  await expect(page.getByTestId('game-passed')).toContainText('Card passed', { timeout: 15_000 })
  await expect(page.getByTestId('game-new-best')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Next card' })).toHaveAttribute(
    'href',
    new RegExp(`#/flashcards/${setId}/play/\\d+$`),
  )

  // Back on the set: one card passed, with its stars; the pass counted as a review.
  await page.getByTestId('game-back-map').click()
  await expect(page.getByTestId('set-play-summary')).toContainText('1 of 2')
  await expect(page.getByTestId('set-play-card').first().getByRole('img')).toBeVisible()
  await expect(page.getByTestId('set-play-start')).toHaveText('Keep playing')
  const state = await page.evaluate(async (id) => {
    const { deck, history } = (window as unknown as Api).engclaw
    return {
      reviewed: (await deck.cards({ setId: id })).find((c) => c.text === 'walk me through')!
        .repetitions,
      tagged: (await history.list()).attempts.filter((a) => a.setId === id).length,
    }
  }, setId)
  expect(state).toEqual({ reviewed: 1, tagged: 5 })
  await app.close()
})
