import { expect, test, type Page } from '@playwright/test'
import { seriousViolations } from './support/axe'
import { configureProvider, openConverse, speakTurn } from './support/converse'
import { FakeLlm } from './support/fake-llm'
import { launchApp } from './support/launch'
import {
  callLog,
  fail,
  heard,
  scored,
  stubSpeech,
  type SpeechScript,
  type Step,
} from './support/speech-stubs'

/**
 * Converse pronunciation coaching and transcript correction, with scripted speech results: marked
 * words, the question, the sound panel and a second try, and correcting a misheard message.
 */
const WRONG = 'I read tree books'
const RIGHT = 'I read three books'

const accepted = (expected: string) => ({
  expected,
  heard: expected,
  confidence: 0,
  said: true,
  alignment: 0,
})
const unclear = (expected: string, got: string) => ({
  expected,
  heard: got,
  confidence: 0.95,
  said: false,
  alignment: -10,
})

/** An analysis of `text` whose third word has the given sounds. */
function analysis(
  text: string,
  third: (ReturnType<typeof accepted> | ReturnType<typeof unclear>)[],
  per = 0.1,
  sounds = third.map((s) => s.expected),
): Step<unknown> {
  const base = scored(70, { transcript: text })
  const words = text.toLowerCase().split(' ')
  return {
    reply: {
      ok: true,
      value: {
        ...base.value,
        differences: {
          ...base.value.differences,
          phoneme_error_rate: per,
          expected_words: words,
          expected_phones: words.map((_, k) => (k === 2 ? sounds : ['a'])),
          phone_reports: words.map((_, k) => (k === 2 ? third : [])),
        },
      },
    },
  }
}

const heardTree = analysis(WRONG, [accepted('t'), unclear('ɹ', 'l'), accepted('i')])
const meantThree = analysis(RIGHT, [unclear('θ', 't'), accepted('ɹ'), accepted('i')], 0.15)
/** The word on its own, said clearly this time. */
const treeAlone = analysis('x x tree', [accepted('t'), accepted('ɹ'), accepted('i')])

let llm: FakeLlm
test.beforeAll(async () => {
  llm = await FakeLlm.start()
})
test.afterAll(() => llm.stop())
test.beforeEach(() => llm.reset())

async function start(script: SpeechScript = {}) {
  const launched = await launchApp({ audio: 'speech' })
  await stubSpeech(launched.app, { transcribe: [heard(WRONG)], analyze: [heardTree], ...script })
  await configureProvider(launched.page, llm.baseUrl)
  await openConverse(launched.page)
  return launched
}

/** One spoken turn, answered and read out. */
async function say(page: Page) {
  await speakTurn(page, 1500)
  await expect(page.getByTestId('converse-marked')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('converse-mic')).toBeEnabled({ timeout: 20_000 })
}

const userText = (n: number): string[] =>
  llm.chats[n]!.body!.messages.filter((m) => m.role === 'user').map((m) => String(m.content))

test('a marked word is asked about, coached, tried again, and kept with the conversation', async () => {
  const { app, page, userData } = await start({ analyze: [heardTree, treeAlone] })
  await say(page)
  expect(userText(0)[0]).toContain('fix "tree"')
  expect(userText(0)[0]).toContain('unconfirmed')
  const question = page.getByTestId('converse-question')
  await expect(question).toContainText('Did you say “tree”?')
  expect(await seriousViolations(page)).toEqual([])

  await page.getByTestId('converse-yes').click()
  const panel = page.getByTestId('converse-sound-panel')
  await expect(panel).toContainText('The /ɹ/ in this word sounded unclear.')
  await expect(question).toHaveCount(0)
  await page.getByTestId('converse-mouth').click()
  await expect(page.getByTestId('converse-mouth')).toHaveAttribute('aria-expanded', 'true')
  expect(await seriousViolations(page)).toEqual([])

  // Note the length of every clip the app plays.
  await page.evaluate(() => {
    const w = window as unknown as { played: number[] }
    w.played = []
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      w.played.push(this.buffer!.duration)
      return play.apply(this, args)
    }
  })
  const lastPlayed = () =>
    page.evaluate(() => (window as unknown as { played: number[] }).played.at(-1))
  const playMine = page.getByTestId('converse-play-mine')
  await playMine.click()
  const said = (await callLog(app)).analyze[0]!.seconds
  await expect.poll(lastPlayed).toBeCloseTo(said, 1)

  await page.getByTestId('converse-try').click()
  await expect(playMine).toBeDisabled()
  await page.waitForTimeout(3000)
  await page.getByTestId('converse-try').click()
  await expect(page.getByTestId('converse-try-result')).toHaveAttribute('data-clear', 'true')
  // The try is a recording of its own: that is what is checked, and what "Play mine" now plays.
  const checked = (await callLog(app)).analyze.at(-1)!
  expect(checked.text).toBe('tree')
  // The turn and the try both ask for the per-sound scores the marks are judged by.
  expect((await callLog(app)).analyze.map((a) => a.soundScores)).toEqual([true, true])
  expect(Math.abs(checked.seconds - said)).toBeGreaterThan(0.2)
  await playMine.click()
  await expect.poll(lastPlayed).toBeCloseTo(checked.seconds, 1)
  // Answering the question and trying again start no new agent turn.
  expect(llm.chats).toHaveLength(1)

  await page.getByTestId('converse-sound-close').click()
  await expect(page.getByTestId('converse-marked')).toBeFocused()
  await app.close()

  const again = await launchApp({ userData })
  await again.page.getByTestId('nav-converse').click()
  await again.page.getByTestId('converse-history').getByRole('button').first().click()
  await again.page.getByTestId('converse-marked').click()
  await expect(again.page.getByTestId('converse-sound-panel')).toBeVisible()
  await expect(again.page.getByTestId('converse-play-mine')).toHaveCount(0)
  await expect(again.page.getByTestId('converse-not-said')).toHaveCount(0)
  await again.app.close()
})

test('a misheard message is corrected with a suggested word and checked against the recording', async () => {
  llm.enqueue({ kind: 'reply', text: 'A tree?' }, { kind: 'reply', text: 'Three books!' })
  const { app, page } = await start({ analyze: [heardTree, meantThree] })
  await say(page)

  await page.getByTestId('converse-no').click()
  const editor = page.getByTestId('converse-editor')
  await expect(editor).toBeVisible()
  await expect(page.getByTestId('converse-edit-text')).toBeFocused()
  await page.getByTestId('converse-suggestion').filter({ hasText: 'three' }).click()
  await expect(page.getByTestId('converse-edit-text')).toHaveValue(RIGHT)
  expect(await seriousViolations(page)).toEqual([])
  await page.getByTestId('converse-edit-check').click()

  const transcript = page.getByTestId('converse-transcript')
  await expect(transcript).toContainText('Three books!', { timeout: 20_000 })
  await expect(transcript).not.toContainText('A tree?')
  await expect(page.getByTestId('converse-edited')).toBeVisible()
  await expect(page.getByTestId('converse-sound-panel')).toContainText(
    'You meant “three”. It sounded like “tree”.',
  )
  const { analyze } = await callLog(app)
  expect(analyze[1]!.text).toBe(RIGHT)
  expect(analyze[1]!.soundScores).toBe(true)
  expect(analyze[1]!.seconds).toBeCloseTo(analyze[0]!.seconds, 3)
  expect(userText(1)).toHaveLength(1)
  expect(userText(1)[0]).toContain(RIGHT)
  expect(userText(1)[0]).toContain('confirmed: the learner meant this word')
  await expect(page.locator('[data-role="user"]')).toHaveCount(1)
  await app.close()
})

test('a corrected word is coached even when no sound stands out', async () => {
  llm.enqueue({ kind: 'reply', text: 'A tree?' }, { kind: 'reply', text: 'Say three once more?' })
  const { app, page } = await start({
    analyze: [heardTree, analysis(RIGHT, [], 0.15, ['θ', 'ɹ', 'i']), treeAlone],
  })
  await say(page)
  await page.getByTestId('converse-not-said').click()
  await page.getByTestId('converse-edit-text').fill(RIGHT)
  await page.getByTestId('converse-edit-check').click()

  const panel = page.getByTestId('converse-sound-panel')
  await expect(panel).toContainText('You meant “three”. It sounded like “tree”.', {
    timeout: 20_000,
  })
  await expect(panel).toContainText('/θɹi/')
  await expect(page.getByTestId('converse-sound-verdict')).toContainText(
    'No single sound stood out',
  )
  await expect(page.getByTestId('converse-mouth')).toHaveCount(0)
  await expect(page.getByTestId('converse-transcript')).toContainText('Say three once more?')
  expect(userText(1)[0]).toContain('no sound stood out')
  expect(await seriousViolations(page)).toEqual([])

  await expect(page.getByTestId('converse-mic')).toBeEnabled({ timeout: 20_000 })
  await page.getByTestId('converse-try').click()
  await page.waitForTimeout(1200)
  await page.getByTestId('converse-try').click()
  await expect(page.getByTestId('converse-try-result')).toContainText('came through clearly')
  await app.close()
})

test('cancel and a failed check leave the message; unrelated text goes without feedback', async () => {
  llm.enqueue({ kind: 'reply', text: 'A tree?' }, { kind: 'reply', text: 'Lovely.' })
  const other = 'The weather is lovely'
  const { app, page } = await start({
    analyze: [heardTree, { reply: fail('FAILED') }, analysis(other, [unclear('ɪ', 'i')], 0.95)],
  })
  await say(page)

  await page.getByTestId('converse-not-said').click()
  await page.getByTestId('converse-edit-text').fill('something else')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('converse-editor')).toHaveCount(0)
  await expect(page.getByTestId('converse-not-said')).toBeFocused()
  await expect(page.getByTestId('converse-transcript')).toContainText('A tree?')

  await page.getByTestId('converse-not-said').click()
  await page.getByTestId('converse-edit-text').fill(other)
  await page.getByTestId('converse-edit-check').click()
  await expect(page.getByTestId('converse-edit-failed')).toBeVisible()
  expect(llm.chats).toHaveLength(1)

  await page.getByTestId('converse-edit-check').click()
  await expect(page.getByTestId('converse-edit-mismatch')).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])
  await page.getByTestId('converse-edit-plain').click()
  await expect(page.getByTestId('converse-transcript')).toContainText('Lovely.', {
    timeout: 20_000,
  })
  await expect(page.getByTestId('converse-marked')).toHaveCount(0)
  expect(userText(1)).toEqual([other])
  await app.close()
})

test('the level in Settings turns marking off', async () => {
  const { app, page } = await start()
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('feedback-off').click()
  await expect(page.getByTestId('feedback-off')).toHaveAttribute('data-state', 'on')
  await openConverse(page)
  await speakTurn(page, 1500)
  await expect(page.getByTestId('converse-transcript')).toContainText('That sounds great', {
    timeout: 20_000,
  })
  await expect(page.getByTestId('converse-marked')).toHaveCount(0)
  await expect(page.getByTestId('converse-question')).toHaveCount(0)
  expect(userText(0)[0]).toContain('no sound stands out')
  await app.close()
})

test('editing a message while listening drops the take and frees the microphone button', async () => {
  llm.enqueue({ kind: 'reply', text: 'A tree?' })
  const { app, page } = await start({ analyze: [heardTree] })
  await say(page)

  await expect(page.getByTestId('converse-mic')).toBeEnabled({ timeout: 20_000 })
  await page.getByTestId('converse-mic').click()
  await expect(page.getByTestId('converse-stop')).toBeVisible()
  await page.getByTestId('converse-not-said').click()

  await expect(page.getByTestId('converse-editor')).toBeVisible()
  await expect(page.getByTestId('converse-stop')).toHaveCount(0)
  await expect(page.getByTestId('converse-mic')).toBeEnabled()
  await app.close()
})
