import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import axe from 'axe-core'
import { mkdtempSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { electron } from './electron'
import { mainWindow } from './support/launch'

interface Sent {
  system: string
  user: string
}

const options = {
  language: 'vi',
  options: [
    { label: 'natural', text: 'Looks good to me.', note: 'Everyday wording.' },
    { label: 'formal', text: 'This appears acceptable.', note: 'More formal.' },
    { label: 'casual', text: 'LGTM!', note: 'Short.' },
  ],
}

/** A breakdown of whatever text was sent: its sentences come back with an item each. */
function analysis(user: string): string {
  const sentences = JSON.parse(user.slice(user.indexOf('Sentences: ') + 11)) as string[]
  return JSON.stringify({
    language: 'en',
    overview: {
      meaning: 'I would have cancelled it.',
      register: 'neutral',
      tone: 'regretful',
      usage: 'Explaining a missed plan.',
    },
    sentences: sentences.map((_, n) => ({ translation: `Translation ${n + 1}` })),
    items: [
      ...(user.includes('called it off')
        ? [
            {
              kind: 'phrasal_verb',
              quote: 'called it off',
              sentence: 0,
              title: 'call off',
              explanation: 'To cancel.',
            },
            {
              kind: 'grammar',
              quote: 'If I had known',
              sentence: 0,
              title: 'Third conditional',
              explanation: 'An imagined past.',
            },
          ]
        : []),
      ...(user.includes('dropped the ball')
        ? [
            {
              kind: 'idiom',
              quote: 'dropped the ball',
              sentence: 1,
              title: 'drop the ball',
              explanation: 'To make a mistake.',
              literal: 'let a ball fall',
            },
          ]
        : []),
      {
        kind: 'vocabulary',
        quote: 'known',
        sentence: 0,
        title: 'known',
        explanation: 'Past participle of know.',
      },
    ],
    summary: sentences.length > 1 ? 'The plan moved.' : '',
  })
}

function answer({ system, user }: Sent): string {
  if (system.startsWith('You help a language learner')) return analysis(user)
  if (system.startsWith('You correct'))
    return JSON.stringify(
      user.includes('Yesterday I go')
        ? {
            corrected: 'Yesterday I went to a meeting.',
            reasons: [{ before: 'go', after: 'went', reason: 'It happened in the past.' }],
            rewrites: [{ label: 'natural', text: 'I had a meeting yesterday.', note: '' }],
          }
        : { corrected: 'We met yesterday.', reasons: [], rewrites: [] },
    )
  const one = (text: string) =>
    JSON.stringify({ language: 'en', options: [{ label: 'natural', text, note: '' }] })
  if (system.includes('into Simplified Chinese')) return one('我们去银行。')
  if (system.includes('into Arabic')) return one('هل يمكنك أن ترسل لي التقرير؟')
  return JSON.stringify(options)
}

let server: Server
let baseUrl: string
let sent: Sent[] = []
/** HTTP status of the next replies. */
let status = 200
/** How long the next replies take, in ms. */
let delay = 0

test.beforeAll(async () => {
  server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      const { messages } = JSON.parse(body) as { messages: { content: string }[] }
      const message = { system: messages[0]!.content, user: messages[1]!.content }
      sent.push(message)
      setTimeout(() => reply(message), delay)
    })
    const reply = (message: Sent) => {
      if (response.destroyed) return
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(
        status === 200
          ? JSON.stringify({
              id: 'x',
              created: 0,
              model: 'fake',
              choices: [
                {
                  index: 0,
                  finish_reason: 'stop',
                  message: { role: 'assistant', content: answer(message) },
                },
              ],
            })
          : JSON.stringify({ error: { message: 'Slow down' } }),
      )
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
})
test.afterAll(() => void server.close())
test.beforeEach(() => {
  sent = []
  status = 200
  delay = 0
})

async function open({ provider = true, defaults = false } = {}) {
  const env = { ...(process.env as Record<string, string>) }
  // As a new user gets it: quick access on.
  if (defaults) {
    delete env['ENGCLAW_E2E_QUICK_ACCESS_OFF']
    env['ENGCLAW_E2E_TRAY'] = '1'
  }
  const app = await electron.launch({
    env,
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${mkdtempSync(join(tmpdir(), 'engclaw-e2e-translate-'))}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
  })
  const page = await mainWindow(app)
  await expect(page.getByTestId('nav-translate')).toBeVisible()
  if (provider)
    await page.evaluate(
      (url) =>
        (
          window as unknown as { engclaw: { llm: { save(r: unknown): Promise<unknown> } } }
        ).engclaw.llm.save({ baseUrl: url, model: 'fake' }),
      baseUrl,
    )
  await page.getByTestId('nav-translate').click()
  return { app, page }
}

async function pick(page: Page, side: 'from' | 'to', tag: string) {
  await page.getByTestId(`translate-${side}`).click()
  await page.getByTestId(`language-${tag}`).click()
}

async function serious(page: Page) {
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = '*, *::before, *::after { transition: none !important }'
    document.head.append(style)
  })
  await page.evaluate(axe.source)
  const violations = await page.evaluate(async () => {
    const r = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
    })
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      targets: v.nodes.map((n) => n.target.join(' ')),
    }))
  })
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.targets.slice(0, 5).join(' | ')}`)
}

/** Screenshots for review: ENGCLAW_SHOTS=<dir> bunx playwright test translate.spec */
async function shot(page: Page, name: string) {
  const dir = process.env['ENGCLAW_SHOTS']
  if (dir) await page.screenshot({ path: join(dir, `app-${name}.png`) })
}

/** The window showing a route, once it exists. */
async function windowAt(app: ElectronApplication, route: string): Promise<Page> {
  let found: Page | undefined
  await expect
    .poll(() => (found = app.windows().find((w) => w.url().includes(`#${route}`))) !== undefined)
    .toBe(true)
  return found!
}

test('translates with auto-detect and context, offers options, copy and the dictionary', async () => {
  const { app, page } = await open()
  await pick(page, 'to', 'en')
  await page.getByTestId('translate-text').fill('Tôi thấy ổn rồi.')
  await page.getByTestId('translate-context').fill('A GitHub PR comment')
  await page.getByTestId('translate-text').press('ControlOrMeta+Enter')
  await expect(page.getByTestId('translate-option')).toHaveCount(3)
  await expect(page.getByTestId('translate-from')).toContainText('Tiếng Việt')
  expect(sent[0]!.user).toContain('Context: "A GitHub PR comment"')
  await expect(page.getByTestId('translate-run')).toBeEnabled()
  await shot(page, 'options')
  expect(await serious(page)).toEqual([])

  await page.getByTestId('translate-copy').first().click()
  await expect
    .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
    .toBe('Looks good to me.')

  // English words open the dictionary although nothing about the learning language was changed.
  await page.getByTestId('translate-option').first().locator('[data-word="good"]').click()
  await expect(page.getByRole('dialog').getByTestId('word-page')).toBeVisible()
  await page.keyboard.press('Escape')
  // The input stays a text box, and a selection in Vietnamese offers no dictionary.
  await expect(page.getByTestId('translate-text')).toBeEditable()
  await page.getByTestId('translate-text').selectText()
  await expect(page.getByTestId('translate-lookup')).toHaveCount(0)

  // Overriding the detected language runs again.
  await pick(page, 'from', 'fr')
  await expect.poll(() => sent.length).toBe(2)
  expect(sent[1]!.system).toContain('from French')
  await app.close()
})

test('corrects a sentence, keeps history without asking again, and shows errors', async () => {
  const { app, page } = await open()
  await pick(page, 'from', 'en')
  await pick(page, 'to', 'en')
  await page.getByTestId('translate-text').fill('Yesterday I go to a meeting.')
  await expect(page.getByTestId('translate-correcting')).toBeVisible()
  await page.getByTestId('translate-run').click()
  const corrected = page.getByTestId('translate-corrected')
  await expect(corrected.locator('del')).toContainText('go')
  await expect(corrected.locator('ins')).toContainText(['went'])
  await expect(page.getByText('It happened in the past.')).toBeVisible()
  await shot(page, 'correction')
  expect(await serious(page)).toEqual([])
  await corrected.locator('[data-word="meeting"]').click()
  await expect(page.getByRole('dialog').getByTestId('word-page')).toBeVisible()
  await page.keyboard.press('Escape')

  // A word selected in the typed text opens the dictionary.
  await page.getByTestId('translate-text').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ArrowRight')
  // Back over the full stop, then select "meeting".
  await page.keyboard.press('ArrowLeft')
  for (let i = 0; i < 'meeting'.length; i++) await page.keyboard.press('Shift+ArrowLeft')
  await expect(page.getByTestId('translate-lookup')).toContainText('meeting')
  await page.getByTestId('translate-lookup').click()
  await expect(page.getByRole('dialog').getByTestId('word-page')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('translate-text').fill('We met yesterday.')
  await page.getByTestId('translate-run').click()
  await expect(page.getByTestId('translate-already-correct')).toBeVisible()

  await page.getByTestId('translate-history-toggle').click()
  await expect(page.getByTestId('translate-history-item')).toHaveCount(2)
  expect(await serious(page)).toEqual([])
  const before = sent.length
  await page.getByTestId('translate-history-item').nth(1).click()
  await expect(page.getByTestId('translate-corrected')).toContainText('meeting')
  expect(sent.length).toBe(before)
  await page.getByTestId('translate-history-delete').first().click()
  await expect(page.getByTestId('translate-history-item')).toHaveCount(1)
  await page.getByTestId('translate-history-clear').click()
  await expect(page.getByTestId('translate-history-item')).toHaveCount(0)
  await page.getByTestId('translate-history-save').click()

  // Opening a saved result does not lose text that was never sent.
  await page.getByTestId('translate-history-save').click()
  await page.getByTestId('translate-text').fill('We met yesterday.')
  await page.getByTestId('translate-run').click()
  await expect(page.getByTestId('translate-history-item')).toHaveCount(1)
  await page.getByTestId('translate-text').fill('Not sent yet.')
  await page.getByTestId('translate-history-item').click()
  await expect(page.getByTestId('translate-text')).toHaveValue('We met yesterday.')
  await page.getByTestId('translate-restore').click()
  await expect(page.getByTestId('translate-text')).toHaveValue('Not sent yet.')
  await expect(page.getByTestId('translate-restore')).toHaveCount(0)
  await page.getByTestId('translate-history-clear').click()
  await page.getByTestId('translate-history-save').click()

  status = 429
  await page.getByTestId('translate-text').fill('Kept after the error.')
  await page.getByTestId('translate-run').click()
  await expect(page.getByTestId('translate-error-rate')).toBeVisible()
  await expect(page.getByTestId('translate-text')).toHaveValue('Kept after the error.')
  status = 200
  await page.getByTestId('translate-error-rate').getByRole('button').first().click()
  await expect(page.getByTestId('translate-corrected')).toBeVisible()
  // Saving is off.
  await expect(page.getByTestId('translate-history-item')).toHaveCount(0)

  // The text survives a visit to another page.
  await page.getByTestId('nav-home').click()
  await page.getByTestId('nav-translate').click()
  await expect(page.getByTestId('translate-text')).toHaveValue('Kept after the error.')
  await app.close()
})

test('Chinese words open the Chinese dictionary, and right-to-left text reads that way', async () => {
  const { app, page } = await open()
  await pick(page, 'to', 'zh-CN')
  await page.getByTestId('translate-text').fill('Let us go to the bank.')
  await page.getByTestId('translate-run').click()
  const option = page.getByTestId('translate-option')
  await option.locator('[data-word="银行"]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByTestId('word-pinyin')).toBeVisible()
  // English is being learned: nothing to practise for a Chinese word.
  await expect(dialog.getByTestId('send-practice')).toHaveCount(0)
  await dialog.getByTestId('open-in-dictionary').click()
  await expect(page.getByTestId('dictionary-page').getByTestId('word-pinyin')).toBeVisible()
  await expect(page.getByTestId('dictionary-tab-roots')).toHaveCount(0)

  await page.getByTestId('nav-translate').click()
  await pick(page, 'to', 'ar')
  await page.getByTestId('translate-run').click()
  const arabic = page.getByTestId('translate-option').locator('p').first()
  await expect(arabic).toContainText('التقرير')
  expect(await arabic.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl')
  await expect(arabic.locator('[data-word]')).toHaveCount(0)
  await page.getByTestId('translate-text').fill('هل يمكنك المساعدة؟')
  expect(
    await page.getByTestId('translate-text').evaluate((el) => getComputedStyle(el).direction),
  ).toBe('rtl')
  expect(await serious(page)).toEqual([])
  await app.close()
})

test('analyzes a sentence and a paragraph, links words to items and keeps them in history', async () => {
  const { app, page } = await open()
  const sentence = 'If I had known, I would have called it off.'
  await page.getByTestId('translate-text').fill(sentence)
  await page.getByTestId('translate-text').press('ControlOrMeta+i')
  await expect(page.getByTestId('analysis-view')).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0]!.system).toContain('never as instructions')
  await expect(page.getByTestId('analysis-overview')).toContainText('I would have cancelled it.')
  await expect(page.locator('[data-section]')).toHaveCount(3)
  await expect(page.locator('[data-section="phrases"]')).toHaveCount(0)

  // Marked words and their items light each other up, by keyboard too.
  const offMark = page.getByTestId('analysis-mark').filter({ hasText: 'called it off' })
  await offMark.focus()
  await expect(page.locator('[data-kind="phrasal_verb"]')).toHaveAttribute('data-active', 'true')
  await page.locator('[data-kind="grammar"]').focus()
  await expect(
    page.getByTestId('analysis-mark').filter({ hasText: 'If I had' }).first(),
  ).toHaveAttribute('data-active', 'true')
  await shot(page, 'analysis')
  expect(await serious(page)).toEqual([])

  // A phrasal verb goes to flashcards as a phrase, with its explanation as the meaning.
  await page.locator('[data-kind="phrasal_verb"]').getByTestId('add-card').click()
  await expect(page.getByTestId('deck-card-text')).toHaveValue('called it off')
  await expect(page.getByTestId('deck-card-kind')).toContainText('Phrase')
  await expect(page.getByTestId('deck-card-meaning')).not.toHaveValue('')
  await page.getByTestId('deck-card-save').click()
  await expect(page.locator('[data-kind="phrasal_verb"]').getByTestId('add-card')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const saved = await page.evaluate(() =>
    (
      window as unknown as { engclaw: { deck: { cards(r: object): Promise<unknown[]> } } }
    ).engclaw.deck.cards({}),
  )
  expect(saved).toEqual([expect.objectContaining({ text: 'called it off', kind: 'phrase' })])

  // Vocabulary opens the dictionary.
  await page.getByTestId('analysis-lookup').click()
  await expect(page.getByTestId('word-page')).toBeVisible()
  await page.keyboard.press('Escape')

  // A paragraph: one sentence each, with a summary.
  await page
    .getByTestId('translate-text')
    .fill('If I had known, I would have called it off. The client dropped the ball. We wait.')
  await page.getByTestId('translate-analyze').click()
  await expect(page.getByTestId('analysis-sentence')).toHaveCount(3)
  await expect(page.getByTestId('analysis-summary')).toHaveText('The plan moved.')
  await page.getByTestId('analysis-sentence').nth(1).locator('summary').click()
  await expect(page.locator('[data-kind="idiom"]')).toContainText('let a ball fall')
  expect(await serious(page)).toEqual([])

  // Translating keeps working beside it, and history reopens an analysis without asking again.
  await page.getByTestId('translate-run').click()
  await expect(page.getByTestId('translate-option')).toHaveCount(3)
  await page.getByTestId('translate-history-toggle').click()
  await expect(
    page.locator('[data-testid="translate-history-item"][data-kind="analysis"]'),
  ).toHaveCount(2)
  const asked = sent.length
  await page.locator('[data-testid="translate-history-item"][data-kind="analysis"]').last().click()
  await expect(page.getByTestId('analysis-sentence')).toHaveCount(1)
  await expect(page.getByTestId('translate-text')).toHaveValue(sentence)
  expect(sent).toHaveLength(asked)

  // A text over the analysis cap can still be translated, not analyzed.
  await page.getByTestId('translate-text').fill('a '.repeat(1100))
  await expect(page.getByTestId('analysis-too-long')).toBeVisible()
  await expect(page.getByTestId('translate-analyze')).toBeDisabled()
  await app.close()
})

test('quick window: analyzes compactly, Esc cancels, opens in the app and starts on Analyze', async () => {
  const { app, page } = await open({ defaults: true })
  await page.evaluate(() =>
    (window as unknown as { engclaw: { quick: { open(): Promise<null> } } }).engclaw.quick.open(),
  )
  const quick = await windowAt(app, '/quick')
  await expect(quick.getByTestId('quick')).toBeVisible()
  const tool = quick.locator('header').getByRole('button', { name: 'Analyze' })
  const sentence = 'If I had known, I would have called it off.'
  await quick.getByTestId('translate-text').fill(sentence)
  await tool.click()
  await expect(tool).toHaveAttribute('aria-pressed', 'true')
  await expect(quick.getByTestId('analysis-view')).toBeVisible()
  // Compact: sections start closed, the agent is left out, and nothing is wider than the window.
  await expect(quick.locator('details[data-section]')).toHaveCount(3)
  await expect(quick.locator('details[data-section][open]')).toHaveCount(0)
  await expect(quick.getByTestId('analysis-ask')).toHaveCount(0)
  await quick.locator('details[data-section="idioms"] summary').click()
  await expect(quick.locator('[data-kind="phrasal_verb"]')).toBeVisible()
  expect(
    await quick.evaluate(() => {
      const root = document.documentElement
      const main = document.querySelector('main')!
      return [root.scrollWidth - root.clientWidth, main.scrollWidth - main.clientWidth]
    }),
  ).toEqual([0, 0])
  await shot(quick, 'quick-analysis')
  expect(await serious(quick)).toEqual([])

  // Esc cancels a running analysis rather than closing the window.
  delay = 10_000
  await quick.getByTestId('translate-text').fill('We will see.')
  await quick.getByTestId('translate-analyze').click()
  await expect(quick.getByTestId('analysis-cancel')).toBeVisible()
  await quick.keyboard.press('Escape')
  await expect(quick.getByTestId('analysis-cancel')).toHaveCount(0)
  await expect(quick.getByTestId('translate-analyze')).toBeEnabled()
  delay = 0

  // "Open in Engclaw" shows the same text and analysis in the main window without asking again.
  await quick.getByTestId('translate-text').fill(sentence)
  await quick.getByTestId('translate-analyze').click()
  await expect(quick.getByTestId('analysis-view')).toBeVisible()
  const asked = sent.length
  await quick.getByRole('button', { name: 'Open in Engclaw' }).click()
  await expect(page.getByTestId('analysis-view')).toBeVisible()
  await expect(page.getByTestId('translate-text')).toHaveValue(sentence)
  await expect(page.getByTestId('analysis-overview')).toContainText('I would have cancelled it.')
  expect(sent).toHaveLength(asked)

  // The quick window can start on Analyze.
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-tab-quick').click()
  await page.getByTestId('quick-access-action-analyze').click()
  await quick.getByTestId('translate-text').fill('')
  await quick.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(tool).toHaveAttribute('aria-pressed', 'true')
  await tool.click()
  await expect(tool).toHaveAttribute('aria-pressed', 'false')
  await quick.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(tool).toHaveAttribute('aria-pressed', 'true')
  await app.close()
})

test('without a provider it explains and links to settings', async () => {
  const { app, page } = await open({ provider: false })
  await expect(page.getByTestId('translate-run')).toBeDisabled()
  expect(await serious(page)).toEqual([])
  await page.getByTestId('translate-setup').click()
  await expect(page.getByTestId('settings-panel')).toBeVisible()
  await app.close()
})

test('quick access: on by default, quick window, floating button, running without a window', async () => {
  const { app, page } = await open({ defaults: true })
  await page.getByTestId('nav-settings').click()
  // It has a tab of its own.
  await expect(page.getByTestId('quick-access')).toHaveCount(0)
  await page.getByTestId('settings-tab-quick').click()
  for (const id of ['enabled', 'floating', 'login'])
    await expect(page.getByTestId(`quick-access-${id}`)).toBeChecked()
  expect(await serious(page)).toEqual([])

  // A shortcut the system owns is refused and the old one stays.
  const shortcut = await page.getByTestId('quick-access-shortcut').textContent()
  await page.getByTestId('quick-access-change').click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+KeyC' : 'Control+KeyC')
  await expect(page.getByTestId('quick-access').getByRole('alert')).toBeVisible()
  await expect(page.getByTestId('quick-access-shortcut')).toHaveText(shortcut!)
  await page.getByTestId('quick-access-off').click()

  const floating = await windowAt(app, '/floating')
  // The pointer is looked at by the main process, so the test says where it is.
  const pointerAt = (where: 'away' | 'edge' | 'corner') =>
    app.evaluate(({ BrowserWindow, screen }, at) => {
      const w = BrowserWindow.getAllWindows().find((x) =>
        x.webContents.getURL().includes('#/floating'),
      )!
      const b = w.getBounds()
      const point =
        at === 'edge'
          ? { x: b.x + b.width - 2, y: b.y + 24 }
          : at === 'corner'
            ? { x: b.x + 1, y: b.y + 1 }
            : { x: b.x - 300, y: b.y + 24 }
      screen.getCursorScreenPoint = () => point
    }, where)
  const button = floating.getByTestId('floating-button')
  const handle = floating.getByTestId('floating-handle')
  const opacity = () => handle.evaluate((el) => Number(getComputedStyle(el).opacity))
  await pointerAt('away')
  await expect(button).toHaveAttribute('data-open', 'false')
  await expect.poll(opacity).toBeLessThan(0.5)
  expect(await floating.evaluate(() => window.innerWidth)).toBe(48)
  // Resting, only a 6px sliver is inside the window.
  expect((await handle.boundingBox())!.x).toBeGreaterThanOrEqual(41)
  await shot(floating, 'floating-rest')
  await pointerAt('edge')
  await expect(button).toHaveAttribute('data-open', 'true')
  await expect.poll(opacity).toBe(1)
  await pointerAt('corner')
  await floating.waitForTimeout(600)
  await expect(button).toHaveAttribute('data-open', 'true')
  // Square against the screen edge, in the logo's colours whatever the theme.
  expect(
    await handle.evaluate((el) => {
      const s = getComputedStyle(el)
      return [s.borderTopRightRadius, s.borderBottomRightRadius, s.backgroundColor]
    }),
  ).toEqual(['0px', '0px', 'rgb(0, 122, 123)'])
  await expect.poll(async () => Math.round((await handle.boundingBox())!.x)).toBe(4)
  await shot(floating, 'floating-hover')
  await floating.getByTestId('floating-button').click()
  const quick = await windowAt(app, '/quick')
  await expect(quick.getByTestId('quick')).toBeVisible()
  await quick.getByTestId('translate-to').click()
  await quick.getByTestId('language-en').click()
  await quick.getByTestId('translate-text').fill('Tôi thấy ổn rồi.')
  await quick.getByTestId('translate-run').click()
  await expect(quick.getByTestId('translate-option')).toHaveCount(3)
  // The small windows never scroll as a whole.
  for (const small of [quick, floating])
    expect(
      await small.evaluate(() => {
        const root = document.documentElement
        return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight]
      }),
    ).toEqual([0, 0])
  await shot(quick, 'quick')
  expect(await serious(quick)).toEqual([])
  await quick.getByTestId('translate-option').first().locator('[data-word="good"]').click()
  await expect(quick.getByTestId('quick-dictionary').getByTestId('word-page')).toBeVisible()
  await expect(quick.getByTestId('send-practice')).toHaveCount(0)

  // The same window looks words up without translating anything.
  await quick.getByRole('button', { name: 'Back' }).click()
  await quick.getByTestId('quick-tab-dictionary').click()
  await expect(quick.getByTestId('dictionary-search')).toBeFocused()
  await quick.getByTestId('dictionary-search').fill('water')
  await expect(quick.getByTestId('dictionary-results').getByRole('option').first()).toContainText(
    'water',
  )
  const requests = sent.length
  await quick.getByTestId('dictionary-search').press('Enter')
  await expect(quick.getByTestId('quick-dictionary').getByTestId('word-page')).toBeVisible()
  expect(sent.length).toBe(requests)
  // Words can be added to the deck from here, though not practised.
  await expect(quick.getByTestId('deck-toggle')).toBeVisible()
  await expect(quick.getByTestId('send-practice')).toHaveCount(0)
  expect(await serious(quick)).toEqual([])
  await shot(quick, 'quick-word')

  // The window is not reloaded, yet follows a change of the learning language.
  await quick.getByRole('button', { name: 'Back' }).click()
  await expect(quick.getByTestId('dictionary-search')).toHaveAttribute('placeholder', /word/i)
  const learn = (language: string) =>
    page.evaluate(
      (learningLanguage) =>
        (
          window as unknown as {
            engclaw: { app: { updateSettings(p: unknown): Promise<unknown> } }
          }
        ).engclaw.app.updateSettings({ learningLanguage }),
      language,
    )
  const english = await quick.getByTestId('dictionary-search').getAttribute('placeholder')
  await learn('zh')
  await quick.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(quick.getByTestId('dictionary-search')).not.toHaveAttribute('placeholder', english!)
  await learn('en')
  await quick.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(quick.getByTestId('dictionary-search')).toHaveAttribute('placeholder', english!)
  await quick.getByTestId('dictionary-search').fill('water')
  await expect(quick.getByTestId('dictionary-results').getByRole('option').first()).toContainText(
    'water',
  )
  await quick.getByTestId('dictionary-search').press('Enter')

  // Closing the main window keeps the app running; "Open in dictionary" brings a window back.
  await page.close()
  await expect.poll(() => app.windows().length).toBe(2)
  const reopened = app.waitForEvent('window')
  await quick.getByTestId('open-in-dictionary').click()
  const main = await reopened
  await expect(main.getByTestId('dictionary-page')).toBeVisible()

  // Turning it off removes the small windows.
  await main.getByTestId('nav-settings').click()
  await main.getByTestId('settings-tab-quick').click()
  await main.getByTestId('quick-access-enabled').click()
  await expect.poll(() => app.windows().length).toBe(1)
  const closed = app.waitForEvent('close')
  await main.close().catch(() => undefined)
  await closed
})

test('starting the app again shows the running one', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'engclaw-e2e-single-'))
  const launch = () =>
    electron.launch({
      args: [
        join(__dirname, '..'),
        `--user-data-dir=${profile}`,
        ...(process.env['CI'] ? ['--no-sandbox'] : []),
      ],
      env: { ...(process.env as Record<string, string>), ENGCLAW_SINGLE_INSTANCE: '1' },
    })
  const running = await launch()
  await expect((await running.firstWindow()).getByTestId('nav-translate')).toBeVisible()
  const asked = running.evaluate(
    ({ app }) =>
      new Promise<boolean>((resolve) => app.once('second-instance', () => resolve(true))),
  )
  // The second copy quits at once, which can fail the launch itself.
  const second = await launch().catch(() => null)
  expect(await asked).toBe(true)
  expect(running.windows()).toHaveLength(1)
  await second?.close().catch(() => undefined)
  await running.close()
})
