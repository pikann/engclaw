import { soundById } from '@engclaw/game'
import type { EngclawApi, PronunciationResult } from '@engclaw/ipc-contract'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FakeLlm } from '../e2e/support/fake-llm'
import { configureProvider } from '../e2e/support/converse'
import { launchApp } from '../e2e/support/launch'
import { buildPack } from '../e2e/support/pack'
import { stubPlayer } from '../e2e/support/shadowing'
import {
  analyzed,
  callLog,
  heard,
  scored,
  stubSpeech,
  type Step,
} from '../e2e/support/speech-stubs'
import { floatCenter, installDesktop, mirror, QUICK_AT } from './support/fake-desktop'
import { DEMO_CUES, DEMO_URL, installFakeVideo, stubYouTube } from './support/fake-video'
import { installCursor, pause, Recorder } from './support/recorder'
import { collapseSidebar, goto, seedGame } from './support/ui'

/**
 * Produces the GIFs in docs/media (run `bun run media`). Every take is scripted: the fake
 * microphone plays a fixed clip and the speech engine returns fixed results, so the GIFs are the
 * same on every run and need no downloaded models, microphone or network. The UI is real. The
 * navigation sidebar is collapsed in every GIF, so each scene opens its page by route first.
 */
const SENTENCE = 'Hello, I am a developer'
// The reference voice is a scripted tone this long; the mouth and tongue animate for as long.
const HEAR_SECONDS = 1.2

async function type(page: Page, testId: string, text: string) {
  const box = page.getByTestId(testId)
  await box.click()
  await box.pressSequentially(text, { delay: 55 })
}

async function recordTake(page: Page, rec: string, stop: string, ms = 2300) {
  await page.getByTestId(rec).click()
  await expect(page.getByTestId(stop)).toBeVisible()
  await pause(page, ms)
  await page.getByTestId(stop).click()
}

/** Hear a word, then step through two of its sounds to show the mouth and tongue for each. */
async function showArticulation(page: Page, root: ReturnType<Page['getByTestId']>) {
  await root.getByTestId('word-hear').click()
  await pause(page, HEAR_SECONDS * 1000 + 900)
  const sounds = root.getByTestId('word-phone')
  for (const i of [0, 3]) {
    await sounds.nth(i).click()
    await pause(page, 1500)
  }
}

test('practice', async () => {
  const { app, page } = await launchApp({ audio: 'speech' })
  await stubSpeech(app, {
    analyze: [
      { ...analyzed(72, { flagged: true, transcript: 'ello i am a developer' }), delayMs: 900 },
    ],
    tts: [{ reply: { ok: true, seconds: HEAR_SECONDS } }],
  })
  await goto(page, '#/practice')
  await collapseSidebar(page)
  await installCursor(page)
  const rec = new Recorder(page)
  rec.start()
  await pause(page, 700)
  await page.getByTestId('practice-mode-sentence').click()
  await type(page, 'practice-text', SENTENCE)
  await pause(page, 500)
  await recordTake(page, 'practice-record', 'practice-stop')
  await expect(page.getByTestId('result-card')).toBeVisible({ timeout: 20_000 })
  await pause(page, 1500)
  // The score is under the technical details: show it, then close them again.
  const technical = page.getByTestId('result-technical').locator('summary').first()
  await technical.click()
  await pause(page, 1800)
  await technical.click()
  await pause(page, 500)
  // Click the flagged word: its sounds, "Hear it", and the mouth and tongue open below.
  await page.getByTestId('result-chips').getByRole('button').first().click()
  const detail = page.getByTestId('word-detail')
  await expect(detail).toBeVisible()
  await detail.scrollIntoViewIfNeeded()
  await pause(page, 900)
  // The sounds sit under a disclosure; open it first.
  const more = detail.locator('summary').first()
  if (await more.count()) {
    await more.click()
    await pause(page, 900)
  }
  await showArticulation(page, detail)
  await pause(page, 1000)
  await rec.save('practice')
  await app.close()
})

test('shadowing', async () => {
  const { app, page } = await launchApp({ audio: 'speech' })
  await stubSpeech(app, {
    analyze: [analyzed(86, { flagged: true, transcript: 'ello i am a developer' })],
  })
  await stubYouTube(app)
  await stubPlayer(app)
  await goto(page, '#/shadowing')
  await expect(page.getByTestId('shadowing-entry')).toBeVisible()
  await collapseSidebar(page)
  await installCursor(page)
  const rec = new Recorder(page)
  rec.start()
  await pause(page, 900)
  // 1. Paste a YouTube link and load it.
  await type(page, 'shadowing-url', DEMO_URL)
  await pause(page, 900)
  await page.getByTestId('shadowing-load').click()
  await expect(page.getByTestId('shadowing-session')).toBeVisible({ timeout: 20_000 })
  await installFakeVideo(page)
  await pause(page, 1800)
  // 2. Record yourself saying the sentence, then read the score.
  await page.getByTestId('shadowing-attempt-record').click()
  await pause(page, 2300)
  await page.getByTestId('shadowing-attempt-record').click()
  await expect(page.getByTestId('shadowing-attempt')).toHaveAttribute('data-phase', 'result', {
    timeout: 20_000,
  })
  await pause(page, 1800)
  // The score is under the technical details.
  const technical = page.getByTestId('result-technical').locator('summary').first()
  await technical.click()
  await page.getByTestId('result-technical').scrollIntoViewIfNeeded()
  await pause(page, 2400)
  await rec.save('shadowing')
  await app.close()
})

test('dictation', async () => {
  const { app, page } = await launchApp({ audio: 'speech' })
  await stubYouTube(app)
  await stubPlayer(app)
  await goto(page, '#/dictation')
  await expect(page.getByTestId('shadowing-entry')).toBeVisible()
  await collapseSidebar(page)
  await installCursor(page)
  const rec = new Recorder(page)
  rec.start()
  await pause(page, 900)
  // 1. Paste a YouTube link and load it.
  await type(page, 'shadowing-url', DEMO_URL)
  await pause(page, 900)
  await page.getByTestId('shadowing-load').click()
  await expect(page.getByTestId('dictation-sheet')).toBeVisible({ timeout: 20_000 })
  await installFakeVideo(page)
  await pause(page, 1800)
  // 2. Some words are hidden at random: type what you hear. The scene knows the sentence, so it
  // types the right word in each blank, with one slip on the last one.
  const words = DEMO_CUES[0]!.text.split(/\s+/).map((w) => w.replace(/[^\w']/g, ''))
  const hidden = await page
    .getByTestId('dictation-sheet')
    .locator(':scope > span')
    .evaluateAll((spans) => spans.map((s, i) => (s.querySelector('input') ? i : -1)).filter((i) => i >= 0))
  expect(hidden.length).toBeGreaterThan(0)
  for (const [blank, token] of hidden.entries()) {
    const answer = words[token]!
    const typed = blank === hidden.length - 1 ? answer.slice(0, -1) + 'x' : answer
    await type(page, `dictation-blank-${blank}`, typed)
    await pause(page, 500)
  }
  await pause(page, 600)
  // 3. Check: each blank is graded and a wrong one shows the answer.
  await page.getByTestId('dictation-check').click()
  await expect(page.getByTestId('dictation-score')).toBeVisible()
  await pause(page, 3200)
  await rec.save('dictation')
  await app.close()
})

test('game', async () => {
  const { app, page } = await launchApp({ audio: 'speech' })
  await stubSpeech(app, { analyze: [analyzed(38), analyzed(93)] })
  await seedGame(page, 3)
  await goto(page, '#/game')
  await expect(page.getByTestId('road-map')).toBeVisible()
  await collapseSidebar(page)
  await installCursor(page)
  const rec = new Recorder(page)
  rec.start()
  await pause(page, 1800)
  // The map first: pick the next chapter, read its preview, press Play.
  await page.getByTestId('game-node-4').click()
  await expect(page.getByTestId('chapter-preview')).toBeVisible()
  await pause(page, 1800)
  await page.getByTestId('preview-play').click()
  await expect(page.getByTestId('game-target')).toBeVisible()
  await pause(page, 1000)
  await recordTake(page, 'game-record', 'game-stop')
  await expect(page.getByTestId('game-feedback')).toBeVisible({ timeout: 15_000 })
  await pause(page, 2000)
  await recordTake(page, 'game-record', 'game-stop')
  await expect(page.getByTestId('game-count')).toHaveText('1/5', { timeout: 15_000 })
  await pause(page, 2500)
  await rec.save('game')
  await app.close()
})

test('dictionary', async () => {
  const { app, page } = await launchApp()
  await stubSpeech(app, { tts: [{ reply: { ok: true, seconds: HEAR_SECONDS } }] })
  await goto(page, '#/dictionary')
  await expect(page.getByTestId('dictionary-page')).toBeVisible()
  await collapseSidebar(page)
  await installCursor(page)
  const rec = new Recorder(page)
  rec.start()
  await pause(page, 800)
  await type(page, 'dictionary-search', 'accel')
  const results = page.getByTestId('dictionary-results')
  await expect(results.getByRole('option', { name: 'accelerate', exact: true })).toBeVisible()
  await pause(page, 900)
  await page.getByTestId('dictionary-search').press('Enter')
  const word = page.getByTestId('word-page')
  await expect(word).toBeVisible()
  await pause(page, 1500)
  // The word page: hear it, and watch the mouth and tongue for each sound.
  const articulation = word.getByTestId('word-articulation')
  await articulation.scrollIntoViewIfNeeded()
  await pause(page, 700)
  await showArticulation(page, word)
  await pause(page, 1000)
  await rec.save('dictionary')
  await app.close()
})

test('converse', async () => {
  const llm = await FakeLlm.start()
  try {
    llm.enqueue({
      kind: 'reply',
      text: 'That sounds great. What did you build today?',
      chunkDelayMs: 60,
    })
    const { app, page } = await launchApp({ audio: 'speech' })
    await stubSpeech(app, { transcribe: [heard(SENTENCE)] })
    await configureProvider(page, llm.baseUrl)
    await goto(page, '#/converse')
    await expect(page.getByTestId('converse')).toBeVisible()
    await collapseSidebar(page)
    await installCursor(page)
    const rec = new Recorder(page)
    rec.start()
    await pause(page, 1000)
    await recordTake(page, 'converse-mic', 'converse-stop', 2200)
    await expect(page.getByTestId('converse-transcript')).toContainText('What did you build', {
      timeout: 20_000,
    })
    await pause(page, 2800)
    await rec.save('converse')
    await app.close()
  } finally {
    await llm.stop()
  }
})

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** A provider that answers Translate: three options, or a correction when From and To match. */
function translator(): Server {
  const options = {
    language: 'vi',
    options: [
      { label: 'natural', text: 'Could you send me the report today?', note: 'Everyday wording.' },
      {
        label: 'formal',
        text: 'Would you mind sending me the report today?',
        note: 'Polite, for a manager.',
      },
      { label: 'casual', text: 'Can you send the report today?', note: 'Short.' },
    ],
  }
  const correction = {
    corrected: 'Yesterday I went to a meeting.',
    reasons: [{ before: 'go', after: 'went', reason: 'It happened in the past.' }],
    rewrites: [{ label: 'natural', text: 'I had a meeting yesterday.', note: '' }],
  }
  return createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      const { messages } = JSON.parse(body) as { messages: { content: string }[] }
      const answer = messages[0]!.content.startsWith('You correct') ? correction : options
      setTimeout(() => {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            id: 'x',
            created: 0,
            model: 'fake',
            choices: [
              {
                index: 0,
                finish_reason: 'stop',
                message: { role: 'assistant', content: JSON.stringify(answer) },
              },
            ],
          }),
        )
      }, 700)
    })
  })
}

async function pickLanguage(page: Page, side: 'from' | 'to', tag: string) {
  await page.getByTestId(`translate-${side}`).click()
  await pause(page, 500)
  await page.getByTestId(`language-${tag}`).click()
  await pause(page, 400)
}

test('translate', async () => {
  const server = translator()
  const url = await listen(server)
  try {
    const { app, page } = await launchApp()
    await configureProvider(page, `${url}/v1`)
    await goto(page, '#/translate')
    await expect(page.getByTestId('translate-text')).toBeVisible()
    await collapseSidebar(page)
    await pickLanguage(page, 'to', 'en')
    await installCursor(page)
    const rec = new Recorder(page)
    rec.start()
    await pause(page, 800)
    await type(page, 'translate-text', 'Bạn gửi báo cáo cho tôi hôm nay được không?')
    await type(page, 'translate-context', 'An email to my boss')
    await pause(page, 400)
    await page.getByTestId('translate-run').click()
    await expect(page.getByTestId('translate-option')).toHaveCount(3)
    await pause(page, 3000)
    // The same language on both sides corrects a sentence instead.
    // (Clear first: choosing a language runs again on whatever is in the box.)
    await page.getByTestId('translate-text').fill('')
    await pickLanguage(page, 'from', 'en')
    await type(page, 'translate-text', 'Yesterday I go to a meeting.')
    await pause(page, 400)
    await page.getByTestId('translate-run').click()
    await expect(page.getByTestId('translate-corrected')).toBeVisible()
    await page.getByTestId('translate-corrected').scrollIntoViewIfNeeded()
    await pause(page, 2800)
    await rec.save('translate')
    await app.close()
  } finally {
    server.close()
  }
})

test('ipa', async () => {
  const sound = soundById('p')!
  const passed = scored(91, { transcript: 'take' })
  const differences = passed.value.differences as unknown as PronunciationResult['differences']
  differences.expected_phones = [[sound.phone]]
  differences.phone_reports = [[]]
  const { app, page } = await launchApp({ audio: 'speech' })
  await stubSpeech(app, {
    analyze: [{ reply: passed, delayMs: 600 }],
    tts: [{ reply: { ok: true, seconds: HEAR_SECONDS } }],
  })
  await goto(page, '#/sounds')
  await expect(page.getByTestId('ipa-learning')).toBeVisible()
  await collapseSidebar(page)
  await installCursor(page)
  const rec = new Recorder(page)
  rec.start()
  await pause(page, 1200)
  await page.getByTestId('sound-stone-p').click()
  await pause(page, 1200)
  await page.getByTestId('sound-preview-play').click()
  await expect(page.getByTestId('articulation')).toBeVisible()
  await pause(page, 2600)
  await page.getByTestId('sound-start').click()
  for (let round = 0; round < 5; round++) {
    await expect(page.getByTestId('sound-round')).toContainText(`${round + 1}`)
    await expect(page.getByTestId('sound-choice-0')).toBeEnabled()
    await pause(page, round < 1 ? 1000 : 150)
    const played = (await callLog(app)).tts.at(-1)!.text
    const first = await page.getByTestId('sound-choice-0').innerText()
    await page.getByTestId(`sound-choice-${first.trim() === played ? 0 : 1}`).click()
    await expect(page.getByTestId('sound-feedback')).toContainText(played)
    await pause(page, round < 1 ? 1000 : 150)
    await page.getByTestId('sound-next').click()
  }
  await expect(page.getByTestId('sound-record')).toBeVisible()
  await pause(page, 900)
  await recordTake(page, 'sound-record', 'sound-stop', 1500)
  await expect(page.getByTestId('sound-details')).toBeVisible({ timeout: 15_000 })
  await pause(page, 2500)
  await rec.save('ipa', { fps: 9 })
  await app.close()
})

/** An analysis of `text` whose third word is heard with the given second sound. */
function thirdWord(text: string, heardSound: string, said: boolean): Step<unknown> {
  const base = scored(said ? 91 : 70, { transcript: text })
  const words = text.toLowerCase().split(' ')
  const report = (expected: string, got: string, ok: boolean) => ({
    expected,
    heard: got,
    confidence: ok ? 0 : 0.95,
    said: ok,
    alignment: ok ? 0 : -10,
  })
  const third = [report('t', 't', true), report('ɹ', heardSound, said), report('i', 'i', true)]
  return {
    reply: {
      ok: true,
      value: {
        ...base.value,
        differences: {
          ...base.value.differences,
          phoneme_error_rate: said ? 0 : 0.1,
          expected_words: words,
          expected_phones: words.map((_, k) => (k === 2 ? third.map((s) => s.expected) : ['a'])),
          phone_reports: words.map((_, k) => (k === 2 ? third : [])),
        },
      },
    },
  }
}

test('coaching', async () => {
  const llm = await FakeLlm.start()
  try {
    llm.enqueue({ kind: 'reply', text: 'Nice. Which tree book did you like?', chunkDelayMs: 50 })
    const { app, page } = await launchApp({ audio: 'speech' })
    await stubSpeech(app, {
      transcribe: [heard('I read tree books')],
      analyze: [thirdWord('I read tree books', 'l', false), thirdWord('x x tree', 'ɹ', true)],
      tts: [{ reply: { ok: true, seconds: HEAR_SECONDS } }],
    })
    await configureProvider(page, llm.baseUrl)
    await goto(page, '#/converse')
    await expect(page.getByTestId('converse')).toBeVisible()
    await collapseSidebar(page)
    await installCursor(page)
    const rec = new Recorder(page)
    rec.start()
    await pause(page, 800)
    await recordTake(page, 'converse-mic', 'converse-stop', 1800)
    await expect(page.getByTestId('converse-question')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('converse-mic')).toBeEnabled({ timeout: 20_000 })
    await pause(page, 1500)
    await page.getByTestId('converse-yes').click()
    await expect(page.getByTestId('converse-sound-panel')).toBeVisible()
    await pause(page, 1800)
    await page.getByTestId('converse-mouth').click()
    await pause(page, 2200)
    await page.getByTestId('converse-try').scrollIntoViewIfNeeded()
    await recordTake(page, 'converse-try', 'converse-try', 1800)
    await expect(page.getByTestId('converse-try-result')).toHaveAttribute('data-clear', 'true', {
      timeout: 15_000,
    })
    await page.getByTestId('converse-try-result').scrollIntoViewIfNeeded()
    await pause(page, 2500)
    await rec.save('coaching')
    await app.close()
  } finally {
    await llm.stop()
  }
})

test('dictionaries', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'engclaw-media-packs-'))
  const pack = buildPack(dir, '1', 'ngôn ngữ', 'language')
  const server = createServer((_, response) => setTimeout(() => response.end(pack), 900))
  const url = await listen(server)
  const catalog = join(dir, 'catalog.json')
  writeFileSync(
    catalog,
    JSON.stringify({
      models: [
        {
          id: 'pack-en-vi',
          name: 'English – Vietnamese',
          license: 'CC BY-SA 4.0',
          repo: 'owner/dictionaries',
          type: 'dataset',
          revision: '1',
          dictionary: { learningLanguage: 'en', targetLanguage: 'vi', version: '1', entries: 1 },
          files: [
            {
              path: 'packs/pack-en-vi.dict.sqlite',
              size: pack.length,
              sha256: createHash('sha256').update(pack).digest('hex'),
            },
          ],
        },
      ],
    }),
  )
  Object.assign(process.env, {
    ENGCLAW_E2E_DICTIONARY_CATALOG: catalog,
    ENGCLAW_E2E_MODELS_URL: url,
  })
  try {
    const { app, page } = await launchApp()
    // Word pictures come from the network; recordings never use it.
    await page.evaluate(() =>
      (window as unknown as { engclaw: EngclawApi }).engclaw.app.updateSettings({
        wordImages: false,
      }),
    )
    await goto(page, '#/settings')
    await page.getByTestId('settings-tab-dictionaries').click()
    await expect(page.getByTestId('dictionaries-en')).toBeVisible()
    await collapseSidebar(page)
    await installCursor(page)
    const rec = new Recorder(page)
    rec.start()
    await pause(page, 1000)
    await page.getByTestId('more-dictionaries').click()
    const offer = page.getByTestId('offer-pack-en-vi')
    await offer.scrollIntoViewIfNeeded()
    await pause(page, 1500)
    await offer.getByRole('button', { name: /Download/ }).click()
    await expect(page.getByTestId('dictionary-pack-en-vi')).toContainText('Downloaded')
    await pause(page, 1500)
    await page
      .getByTestId('dictionary-pack-en-vi')
      .getByRole('button', { name: /default/i })
      .click()
    await pause(page, 1500)
    await goto(page, '#/dictionary')
    await type(page, 'dictionary-search', 'language')
    await expect(page.getByTestId('dictionary-results').getByRole('option').first()).toHaveText(
      'language',
    )
    await pause(page, 700)
    await page.getByTestId('dictionary-search').press('Enter')
    await expect(page.getByTestId('dictionary-switcher')).toBeVisible()
    await pause(page, 2200)
    await page
      .getByTestId('dictionary-switcher')
      .getByRole('radio', { name: 'Engclaw English' })
      .click()
    await pause(page, 2500)
    await rec.save('dictionaries')
    await app.close()
  } finally {
    server.close()
  }
})

/** The window showing a route, once it exists. */
async function windowAt(app: ElectronApplication, route: string): Promise<Page> {
  let found: Page | undefined
  await expect
    .poll(() => (found = app.windows().find((w) => w.url().includes(`#${route}`))) !== undefined)
    .toBe(true)
  return found!
}

test('quick-translate', async () => {
  const server = translator()
  const url = await listen(server)
  // This scene is about quick access, which the other scenes run without.
  delete process.env['ENGCLAW_E2E_QUICK_ACCESS_OFF']
  process.env['ENGCLAW_E2E_TRAY'] = '1'
  try {
    const { app, page } = await launchApp()
    await configureProvider(page, `${url}/v1`)
    const floating = await windowAt(app, '/floating')
    await expect(floating.getByTestId('floating-button')).toBeVisible()
    // The main process watches the pointer, so the scene says where it is.
    const pointerAt = (near: boolean) =>
      app.evaluate(({ BrowserWindow, screen }, near) => {
        const w = BrowserWindow.getAllWindows().find((x) =>
          x.webContents.getURL().includes('#/floating'),
        )!
        const b = w.getBounds()
        const point = { x: near ? b.x + b.width - 2 : b.x - 300, y: b.y + 24 }
        screen.getCursorScreenPoint = () => point
      }, near)
    await pointerAt(false)
    await installDesktop(page)
    await installCursor(page)
    let quick: Page | undefined
    const rec = new Recorder(page, async () => {
      await mirror(page, 'stage-float', floating)
      if (quick) await mirror(page, 'stage-quick', quick)
    })
    /** Moves the drawn pointer to an element of the quick window, then clicks the real one. */
    const press = async (target: Locator) => {
      const box = (await target.boundingBox())!
      await page.mouse.click(
        QUICK_AT.x + box.x + box.width / 2,
        QUICK_AT.y + box.y + box.height / 2,
      )
      await pause(page, 300)
      await target.click()
    }
    rec.start()
    await pause(page, 1500)
    // 1. In another app, the floating button at the screen edge opens the small window.
    const at = await floatCenter(page)
    await page.mouse.move(at.x - 8, at.y, { steps: 8 })
    await pointerAt(true)
    await pause(page, 1000)
    await page.mouse.click(at.x - 8, at.y)
    await floating.getByTestId('floating-button').click()
    const opened = await windowAt(app, '/quick')
    await expect(opened.getByTestId('quick')).toBeVisible()
    await opened.setViewportSize({ width: QUICK_AT.width, height: QUICK_AT.height })
    quick = opened
    await mirror(page, 'stage-quick', opened)
    await page.evaluate(() => (document.getElementById('stage-quick')!.style.display = 'block'))
    await pointerAt(false)
    await pause(page, 900)
    // 2. Write in your own language and pick an English version.
    await press(opened.getByTestId('translate-to'))
    await pause(page, 400)
    await press(opened.getByTestId('language-en'))
    await press(opened.getByTestId('translate-text'))
    await opened
      .getByTestId('translate-text')
      .pressSequentially('Bạn gửi báo cáo cho tôi hôm nay được không?', { delay: 45 })
    await pause(page, 400)
    await press(opened.getByTestId('translate-run'))
    await expect(opened.getByTestId('translate-option')).toHaveCount(3)
    await pause(page, 2200)
    // 3. Copy one, close the window and paste it into the mail.
    await press(opened.getByTestId('translate-copy').nth(1))
    await expect
      .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
      .toBe('Would you mind sending me the report today?')
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
    await pause(page, 1200)
    await page.evaluate(() => (document.getElementById('stage-quick')!.style.display = 'none'))
    quick = undefined
    await pause(page, 600)
    await page.mouse.click(360, 320)
    await page.evaluate(
      (text) => (document.getElementById('stage-body')!.textContent = text),
      copied,
    )
    await pause(page, 2500)
    await rec.save('quick-translate', { fps: 10 })
    await app.close()
  } finally {
    process.env['ENGCLAW_E2E_QUICK_ACCESS_OFF'] = '1'
    delete process.env['ENGCLAW_E2E_TRAY']
    server.close()
  }
})
