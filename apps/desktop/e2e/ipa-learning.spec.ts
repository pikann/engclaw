import { SOUNDS, soundById } from '@engclaw/game'
import type { PronunciationResult } from '@engclaw/ipc-contract'
import { expect, test, type Page } from '@playwright/test'
import axe from 'axe-core'
import { launchApp } from './support/launch'
import { chooseLearningLanguage } from './support/learning-language'
import { callLog, scored, stubSpeech, type Step } from './support/speech-stubs'

const sound = soundById('p')!

/** An analysis in which the chapter's sound is heard, or comes out as something else. */
function take(heardAs: string | null = null): Step<unknown> {
  const reply = scored(heardAs ? 60 : 91, { transcript: 'take' })
  const differences = reply.value.differences as unknown as PronunciationResult['differences']
  differences.expected_phones = [[sound.phone]]
  differences.phone_reports = [
    heardAs ? [{ expected: sound.phone, heard: heardAs, confidence: 1, said: false }] : [],
  ]
  return { reply }
}

async function record(page: Page) {
  const start = page.getByTestId('sound-record')
  await start.click()
  await expect(page.getByTestId('sound-stop')).toBeVisible()
  await page.waitForTimeout(700)
  await page.getByTestId('sound-stop').click()
}

/** Answers every listening round, reading the right word from the last text sent to the voice. */
async function listen(page: Page, app: Parameters<typeof callLog>[0]) {
  for (let round = 0; round < 5; round++) {
    await expect(page.getByTestId('sound-round')).toContainText(`${round + 1}`)
    await expect(page.getByTestId('sound-choice-0')).toBeEnabled()
    const played = (await callLog(app)).tts.at(-1)!.text
    const first = await page.getByTestId('sound-choice-0').innerText()
    await page.getByTestId(`sound-choice-${first.trim() === played ? 0 : 1}`).click()
    await expect(page.getByTestId('sound-feedback')).toContainText(played)
    await page.getByTestId('sound-next').click()
  }
}

test('a sound chapter is played from the map to three stars and stays passed', async () => {
  const first = await launchApp({ audio: 'speech' })
  const { page, app, userData } = first
  try {
    await stubSpeech(app, { analyze: [take('b'), take()] })
    await page.getByTestId('nav-sounds').click()
    await expect(page.getByTestId('ipa-learning')).toBeVisible()
    await expect(page.locator('[data-testid^="sound-stone-"]')).toHaveCount(SOUNDS.length)
    await expect(page.getByTestId('sound-stone-b')).toHaveAttribute('data-state', 'locked')
    await page.getByTestId('sound-stone-b').click({ force: true })
    await expect(page.getByTestId('sound-preview')).toContainText('Pass /p/ first.')
    await expect(page.getByTestId('sound-preview-play')).toHaveCount(0)

    await page.getByTestId('sound-stone-p').click()
    await page.getByTestId('sound-preview-play').click()
    await expect(page.getByTestId('nav-sounds')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('sound-symbol')).toHaveText('p')
    await expect(page.getByTestId('articulation')).toBeVisible()
    await page.getByTestId('sound-start').click()
    await listen(page, app)

    for (const [i, word] of sound.words.entries()) {
      await expect(page.getByTestId('sound-line')).toContainText(word)
      await record(page)
      if (i === 0) {
        // The first recording misses the sound: the word stays, with what was heard.
        await expect(page.getByTestId('sound-feedback')).toContainText('/b/')
        await record(page)
      }
      await expect(page.getByTestId('sound-feedback').locator('[data-verdict]')).toHaveAttribute(
        'data-verdict',
        'passed',
      )
      await expect(page.getByTestId('sound-details')).toBeVisible()
      await page.getByTestId('sound-next').click()
    }

    await expect(page.getByTestId('sound-boss')).toBeVisible()
    await record(page)
    await page.getByTestId('sound-next').click()
    await expect(page.getByTestId('sound-complete').locator('[data-stars]')).toHaveAttribute(
      'data-stars',
      '3',
    )
    expect((await callLog(app)).analyze.at(-1)?.text).toBe(sound.sentence)
    await expect(page.getByTestId('sound-to-next')).toContainText('/b/')
    await page.getByTestId('sound-to-map').click()
    await expect(page.getByTestId('sound-stone-p')).toHaveAttribute('data-state', 'passed')
    await expect(page.getByTestId('sound-stone-b')).toHaveAttribute('data-state', 'current')
  } finally {
    await app.close()
  }

  const second = await launchApp({ userData })
  try {
    await second.page.getByTestId('nav-sounds').click()
    await expect(second.page.getByTestId('sound-stone-p')).toHaveAttribute('data-state', 'passed')
  } finally {
    await second.app.close()
  }
})

test('a stubborn word can wait, and leaving a chapter asks first', async () => {
  const { page, app } = await launchApp({ audio: 'speech' })
  try {
    await stubSpeech(app, {
      analyze: [take('b'), take('b'), take('b'), take('b'), take()],
    })
    await page.getByTestId('nav-sounds').click()
    await page.getByTestId('sound-preview-play').click()
    await page.getByTestId('sound-start').click()
    await listen(page, app)
    await record(page)
    await expect(page.getByTestId('sound-later')).toHaveCount(0)
    await record(page)
    await page.getByTestId('sound-later').click()
    await expect(page.getByTestId('sound-line')).toContainText(sound.words[1]!)

    // A word that passes after two misses offers only the way on.
    await record(page)
    await record(page)
    await expect(page.getByTestId('sound-later')).toBeVisible()
    await record(page)
    await expect(page.getByTestId('sound-next')).toBeVisible()
    await expect(page.getByTestId('sound-later')).toHaveCount(0)

    await page.getByTestId('sound-leave').click()
    await page.getByTestId('sound-leave-stay').click()
    await expect(page.getByTestId('sound-leave-dialog')).toHaveCount(0)
    await expect(page.getByTestId('sound-say')).toBeVisible()
    await page.getByTestId('sound-leave').click()
    await page.getByTestId('sound-leave-confirm').click()
    await expect(page.getByTestId('ipa-learning')).toBeVisible()
  } finally {
    await app.close()
  }
})

test('the map is walked with the arrow keys', async () => {
  const { page, app } = await launchApp()
  try {
    await page.getByTestId('nav-sounds').click()
    await page.getByTestId('sound-stone-p').click()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByTestId('sound-stone-b')).toBeFocused()
    await expect(page.getByTestId('sound-preview')).toContainText('/b/')
    await page.getByTestId('sound-continue').click()
    await expect(page.getByTestId('sound-preview')).toContainText('/p/')
  } finally {
    await app.close()
  }
})

test('IPA learning belongs to English, and Practice has no IPA tab', async () => {
  const { page, app } = await launchApp()
  try {
    await page.getByTestId('nav-practice').click()
    await expect(page.locator('[data-testid^="practice-mode-"]')).toHaveCount(2)
    await expect(page.getByTestId('nav-sounds')).toBeVisible()
    await chooseLearningLanguage(page, 'zh')
    await expect(page.getByTestId('nav-sounds')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

for (const theme of ['light', 'dark']) {
  test(`map and chapter have no serious axe violations (${theme})`, async () => {
    const { page, app } = await launchApp()
    const check = async (where: string) => {
      await page.waitForTimeout(400)
      await page.evaluate(axe.source)
      const bad = await page.evaluate(async () => {
        const r = await (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        })
        return r.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
      })
      expect(bad, where).toEqual([])
    }
    try {
      await stubSpeech(app, { analyze: [take('b')] })
      await page.getByTestId('nav-settings').click()
      await page.getByTestId(`theme-${theme}`).click()
      await page.getByTestId('nav-sounds').click()
      await check('map')
      await page.getByTestId('sound-preview-play').click()
      await check('meet')
      await page.getByTestId('sound-start').click()
      await expect(page.getByTestId('sound-choice-0')).toBeEnabled()
      await page.getByTestId('sound-choice-0').click()
      await check('listen')
      await page.getByTestId('sound-next').click()
      for (let i = 1; i < 5; i++) {
        await expect(page.getByTestId('sound-choice-0')).toBeEnabled()
        await page.getByTestId('sound-choice-0').click()
        await page.getByTestId('sound-next').click()
      }
      await record(page)
      await expect(page.getByTestId('sound-score')).toBeVisible()
      await check('say')
    } finally {
      await app.close()
    }
  })
}
