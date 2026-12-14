import { expect, test, type Page } from '@playwright/test'
import axe from 'axe-core'
import { mkdtempSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { electron } from './electron'
import { mainWindow } from './support/launch'

const ESSAY = `Some people think that cities should ban cars from their centres. In my opinion this is a good idea, although it need careful planning.

First, cars is the main source of noise and dirty air in many towns. When the streets are closed to traffic, peoples can walk and cycle without fear, and small shops often recieve more visitors.

However, a ban can be hard for old people or for workers who live far away. The government should therefore build cheap and frequent public transport before it closes any road.

In conclusion, I support the idea, but only if there is another way to travel.`

const criterion = (band: number, strengths: string, improve: string) => ({
  band,
  strengths,
  improve,
})
const FEEDBACK = JSON.stringify({
  criteria: {
    task: criterion(5, 'A clear opinion.', 'Develop each idea with an example.'),
    coherence: criterion(6, 'Logical paragraphs.', 'Vary the linking words.'),
    lexical: criterion(6, 'Topic words such as "public transport".', 'Use more precise words.'),
    grammar: criterion(5, 'Some complex sentences.', 'Check agreement.'),
  },
  corrections: [
    { quote: 'it need', fix: 'it needs', category: 'grammar', reason: 'Third person singular.' },
    { quote: 'cars is', fix: 'cars are', category: 'grammar', reason: 'Plural subject.' },
    { quote: 'peoples', fix: 'people', category: 'vocabulary', reason: 'Already plural.' },
    { quote: 'recieve', fix: 'receive', category: 'spelling', reason: 'Spelling.' },
  ],
  priorities: ['Subject and verb agreement', 'Examples for each idea'],
})

type Reply = { content: string } | { status: number } | { hang: true }
let replies: Reply[] = []
let server: Server
let baseUrl: string

test.beforeAll(async () => {
  server = createServer((request, response) => {
    request.resume()
    request.on('end', () => {
      const next = replies.shift() ?? { status: 500 }
      if ('hang' in next) return
      const status = 'status' in next ? next.status : 200
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(
        JSON.stringify(
          'content' in next
            ? {
                id: 'x',
                created: 0,
                model: 'fake',
                choices: [
                  {
                    index: 0,
                    finish_reason: 'stop',
                    message: { role: 'assistant', content: next.content },
                  },
                ],
              }
            : { error: { message: 'Slow down' } },
        ),
      )
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
})
test.afterAll(() => {
  server.closeAllConnections()
  server.close()
})
test.beforeEach(() => (replies = []))

async function open(userData: string, provider = true) {
  const app = await electron.launch({
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${userData}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
  })
  const page = await mainWindow(app)
  await expect(page.getByTestId('nav-writing')).toBeVisible()
  if (provider)
    await page.evaluate(
      (url) =>
        (
          window as unknown as { engclaw: { llm: { save(r: unknown): Promise<unknown> } } }
        ).engclaw.llm.save({ baseUrl: url, model: 'fake' }),
      baseUrl,
    )
  await page.getByTestId('nav-writing').click()
  return { app, page }
}

async function serious(page: Page) {
  await page.waitForTimeout(400)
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

/** Screenshots for review: ENGCLAW_SHOTS=<dir> bunx playwright test writing.spec */
async function shot(page: Page, name: string) {
  const dir = process.env['ENGCLAW_SHOTS']
  if (dir) await page.screenshot({ path: join(dir, `writing-${name}.png`) })
}

const content = (text: string) => ({ content: text })
const userData = () => mkdtempSync(join(tmpdir(), 'engclaw-e2e-writing-'))

test('checks an essay, improves it, and keeps it over a restart', async () => {
  const dir = userData()
  let { app, page } = await open(dir)
  await shot(page, 'empty')
  replies.push(content('{"question":"Should cities ban cars from their centres?"}'))
  await page.getByTestId('writing-suggest').click()
  await expect(page.getByTestId('writing-question')).toHaveValue(/ban cars/)
  await page.getByTestId('writing-draft').fill(ESSAY)
  await expect(page.getByTestId('writing-short')).toBeVisible()

  replies.push(content(FEEDBACK))
  await page.getByTestId('writing-draft').press('ControlOrMeta+Enter')
  await expect(page.getByTestId('writing-overall')).toHaveText('5.5')
  await expect(page.getByTestId('writing-mark')).toHaveCount(4)
  await expect(page.getByTestId('writing-check')).toBeEnabled()
  // Let the button finish fading in before the picture.
  await page.waitForTimeout(400)
  await shot(page, 'feedback')
  await page.getByTestId('writing-mark').nth(3).click()
  await expect(page.getByTestId('writing-correction').nth(3)).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByTestId('writing-filter-spelling').click()
  await expect(page.getByTestId('writing-correction')).toHaveCount(1)
  await page.getByTestId('writing-filter-all').click()
  await page.getByTestId('writing-checked-text').scrollIntoViewIfNeeded()
  await shot(page, 'corrections')
  expect(await serious(page)).toEqual([])

  replies.push(content(JSON.stringify({ rewrite: ESSAY.replace('it need', 'it requires') })))
  await page.getByTestId('writing-rewrite').click()
  await expect(page.getByTestId('writing-improved')).toContainText('requires')
  await page.getByTestId('writing-improved').scrollIntoViewIfNeeded()
  await shot(page, 'improved')

  replies.push(content(FEEDBACK.replaceAll('"band":5', '"band":6')))
  await page.getByTestId('writing-draft').fill(ESSAY.replace('it need', 'it needs'))
  await page.getByTestId('writing-check').click()
  await expect(page.getByTestId('writing-overall')).toHaveText('6.0')
  await expect(page.getByTestId('writing-compare')).toBeVisible()
  await page.getByTestId('writing-compare').scrollIntoViewIfNeeded()
  await shot(page, 'compare')

  await app.close()
  ;({ app, page } = await open(dir))
  await expect(page.getByTestId('writing-draft')).toHaveValue(/it needs careful/)
  await expect(page.getByTestId('writing-attempt')).toHaveCount(2)

  await page.getByTestId('writing-new').click()
  await expect(page.getByTestId('writing-draft')).toHaveValue('')
  await page.getByTestId('writing-history-toggle').click()
  await expect(page.getByTestId('writing-piece')).toHaveCount(1)
  await page.getByTestId('writing-piece').click()
  await expect(page.getByTestId('writing-overall')).toHaveText('6.0')
  await shot(page, 'history')
  await page.getByTestId('writing-delete').click()
  await page.getByTestId('writing-delete-confirm').click()
  await expect(page.getByTestId('writing-piece')).toHaveCount(0)
  await expect(page.getByTestId('writing-draft')).toHaveValue('')
  await app.close()
})

test('keeps the text when a check fails or is cancelled, and asks for a provider', async () => {
  const none = await open(userData(), false)
  await expect(none.page.getByTestId('writing-setup')).toBeVisible()
  await expect(none.page.getByTestId('writing-check')).toBeDisabled()
  await none.app.close()

  const { app, page } = await open(userData())
  await page.getByTestId('writing-draft').fill('I has a cat.')
  replies.push({ status: 429 })
  await page.getByTestId('writing-check').click()
  await expect(page.getByTestId('translate-error-rate')).toBeVisible()
  replies.push({ hang: true })
  await page.getByTestId('writing-check').click()
  await page.getByTestId('writing-cancel').click()
  await expect(page.getByTestId('writing-cancel')).toHaveCount(0)
  await expect(page.getByTestId('writing-draft')).toHaveValue('I has a cat.')
  await app.close()
})

test('reaches every sidebar entry in the smallest window', async () => {
  const { app, page } = await open(userData(), false)
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) w.setContentSize(960, 600)
  })
  const history = page.getByTestId('nav-history')
  await page.getByTestId('nav-home').hover()
  await expect(async () => {
    await page.mouse.wheel(0, 600)
    await expect(history).toBeInViewport({ ratio: 1, timeout: 500 })
  }).toPass({ timeout: 5000 })
  await app.close()
})
