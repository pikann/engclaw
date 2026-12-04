import type { EngclawApi } from '@engclaw/ipc-contract'
import { expect, test, type Page } from '@playwright/test'
import axe from 'axe-core'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { launchApp, modelsUserData } from './support/launch'
import { chooseLearningLanguage } from './support/learning-language'
import { callLog, stubSpeech, waitForCalls } from './support/speech-stubs'

const SAMPLE = 'The weather is really lovely this morning.'

const savedVoice = (page: Page) =>
  page.evaluate(
    async () =>
      (await (window as unknown as { engclaw: EngclawApi }).engclaw.app.getSettings())
        .practiceVoice,
  )

async function serious(page: Page) {
  await page.evaluate(axe.source)
  const violations = await page.evaluate(async () =>
    (
      await (window as unknown as { axe: typeof axe }).axe.run(
        document.querySelector('[data-testid="settings-panel"]')!,
        { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      )
    ).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  )
  return violations
}

async function practiceSentence(page: Page) {
  await page.getByTestId('nav-practice').click()
  await page.getByTestId('practice-mode-sentence').click()
  await page.getByTestId('practice-text').fill('Hello there')
}

test('the practice voice is chosen in Settings or beside the reference, and survives a restart', async () => {
  const first = await launchApp()
  try {
    const { app, page } = first
    await stubSpeech(app, {})
    await page.getByTestId('nav-settings').click()
    // The practice screen stays mounted behind other pages, so each control is found in its page.
    const settings = page.getByTestId('settings-panel')
    const female = settings.getByTestId('practice-voice-female')
    const male = settings.getByTestId('practice-voice-male')
    await expect(female).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByRole('radiogroup', { name: 'Practice voice (English)' })).toBeVisible()
    expect(await serious(page)).toEqual([])

    await male.click()
    await expect(male).toHaveAttribute('aria-checked', 'true')
    await expect.poll(() => savedVoice(page)).toBe('male')
    // The chosen voice stays chosen when it is pressed again.
    await male.click()
    await expect(male).toHaveAttribute('aria-checked', 'true')

    await page.getByRole('button', { name: 'Play sample' }).click()
    await waitForCalls(app, 'tts')
    expect((await callLog(app)).tts[0]!.text).toBe(SAMPLE)

    // The same choice beside "Hear the reference", changed from the keyboard.
    await practiceSentence(page)
    const card = page.getByTestId('practice-card')
    const beside = card.getByTestId('practice-voice-male')
    await expect(beside).toHaveAttribute('aria-checked', 'true')
    await expect(card.getByTestId('practice-voice')).toHaveAccessibleDescription(
      'Changes the examples and the reference used for scoring.',
    )
    await beside.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(card.getByTestId('practice-voice-female')).toBeFocused()
    await page.keyboard.press('Space')
    await expect.poll(() => savedVoice(page)).toBe('female')
    await beside.click()
    await expect.poll(() => savedVoice(page)).toBe('male')
  } finally {
    await first.app.close()
  }

  const second = await launchApp({ userData: first.userData })
  try {
    await second.page.getByTestId('nav-settings').click()
    await expect(
      second.page.getByTestId('settings-panel').getByTestId('practice-voice-male'),
    ).toHaveAttribute('aria-checked', 'true')
  } finally {
    await second.app.close()
  }
})

test('Mandarin shows no voice picker', async () => {
  const { app, page } = await launchApp()
  try {
    await chooseLearningLanguage(page, 'zh')
    await page.getByTestId('nav-settings').click()
    await expect(page.getByTestId('settings-panel')).toBeVisible()
    await expect(page.getByTestId('setting-run-setup')).toBeVisible()
    await expect(page.getByTestId('practice-voice')).toHaveCount(0)
    await page.getByTestId('nav-practice').click()
    await page.getByTestId('practice-mode-sentence').click()
    await page.getByTestId('practice-text').fill('你好')
    await expect(page.getByRole('button', { name: /hear/i }).first()).toBeVisible()
    await expect(page.getByTestId('practice-voice')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('both voices speak with the installed reference model', async () => {
  test.skip(!modelsUserData, 'needs ENGCLAW_E2E_USER_DATA with the reference voice model')
  const { app, page, userData } = await launchApp({ withModels: true })
  try {
    await page.getByTestId('nav-settings').click()
    const cache = join(userData, 'tts-cache')
    const folders = () => (existsSync(cache) ? readdirSync(cache) : [])
    for (const [voice, folder] of [
      ['female', /af_heart-model_quantized$/],
      ['male', /am_michael-model_quantized-x1\.16$/],
    ] as const) {
      const settings = page.getByTestId('settings-panel')
      await settings.getByTestId(`practice-voice-${voice}`).click()
      const play = settings.getByTestId('hear-reference')
      await play.click()
      await expect(play).toHaveAttribute('data-playback', 'playing', { timeout: 60_000 })
      await expect(play).toHaveAttribute('data-playback', 'idle', { timeout: 30_000 })
      await expect(settings.getByTestId('hear-reference-error')).toHaveCount(0)
      expect(folders().some((f) => folder.test(f))).toBe(true)
    }
  } finally {
    await app.close()
  }
})
