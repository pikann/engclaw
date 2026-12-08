import { expect, test, type Page } from '@playwright/test'
import { FakeLlm } from './support/fake-llm'
import { configureProvider, openConverse, speakTurn } from './support/converse'
import { launchApp } from './support/launch'
import { heard, stubSpeech } from './support/speech-stubs'
import type { EngclawApi } from '@engclaw/ipc-contract'

/**
 * Grammar feedback in Converse (ENGC-278): each message is checked beside the reply, and the
 * learner sees what to fix and why, more natural ways to say it, or "Looks good".
 */
type Win = { engclaw: EngclawApi }
const REPLY = 'That sounds fun. What did you buy?'

let llm: FakeLlm
test.beforeAll(async () => {
  llm = await FakeLlm.start()
})
test.afterAll(() => llm.stop())
test.beforeEach(() => llm.reset())

async function start(said: string[], settings: { grammarFeedback?: boolean } = {}) {
  const { app, page } = await launchApp()
  await stubSpeech(app, { transcribe: said.map((s) => heard(s)) })
  await configureProvider(page, llm.baseUrl)
  if (settings.grammarFeedback !== undefined)
    await page.evaluate(
      (patch) => (window as unknown as Win).engclaw.app.updateSettings(patch),
      settings,
    )
  await openConverse(page)
  return { app, page }
}

async function turn(page: Page, said: string): Promise<void> {
  await speakTurn(page, 1200)
  await expect(page.getByTestId('converse-transcript')).toContainText(said, { timeout: 20_000 })
  await expect(page.getByTestId('converse-mic')).toBeEnabled({ timeout: 20_000 })
}

test('a mistake shows the corrected sentence, highlighted, with a reason per change', async () => {
  const said = 'yesterday I go to the market'
  llm.enqueue({ kind: 'reply', text: REPLY })
  llm.enqueueGrammar({
    kind: 'grammar',
    corrected: 'yesterday I went to the market',
    reasons: [{ before: 'go', after: 'went', reason: 'Use the past tense for yesterday.' }],
    rewrites: [{ label: 'Natural', text: 'I went to the market yesterday' }],
  })
  const { app, page } = await start([said])
  await turn(page, said)

  const card = page.getByTestId('converse-grammar')
  await expect(card).toBeVisible({ timeout: 20_000 })
  await expect(card.locator('del')).toContainText('go')
  await expect(card.locator('ins')).toContainText('went')
  await expect(page.getByTestId('converse-grammar-reasons')).toContainText(
    'Use the past tense for yesterday.',
  )
  await expect(page.getByTestId('converse-grammar-rewrite')).toContainText(
    'I went to the market yesterday',
  )
  // The reply was not held back by the check, and the check was its own request.
  await expect(page.getByTestId('converse-transcript')).toContainText(REPLY)
  expect(llm.chats).toHaveLength(1)
  expect(llm.grammarChecks).toHaveLength(1)
  expect(FakeLlm.userText(llm.grammarChecks[0]!)).toContain(said)
  await app.close()
})

test('a correct but unnatural message offers a more natural way, labelled with its tone', async () => {
  const said = 'I am very hungry now'
  llm.enqueueGrammar({
    kind: 'grammar',
    corrected: said,
    rewrites: [{ label: 'Casual', text: "I'm starving", note: 'Common with friends.' }],
  })
  const { app, page } = await start([said])
  await turn(page, said)

  const card = page.getByTestId('converse-grammar')
  await expect(card).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('converse-grammar-corrected')).toHaveCount(0)
  const rewrite = page.getByTestId('converse-grammar-rewrite')
  await expect(rewrite).toContainText('Casual')
  await expect(rewrite).toContainText("I'm starving")
  await expect(rewrite.getByTestId('converse-grammar-hear')).toBeVisible()
  await app.close()
})

test('a correct and natural message says it looks good', async () => {
  const said = 'I went to the market yesterday'
  const { app, page } = await start([said])
  await turn(page, said)
  await expect(page.getByTestId('converse-grammar-good')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('converse-grammar')).toHaveCount(0)
  await app.close()
})

test('a failed check is shown, the conversation goes on, and it can be retried', async () => {
  const said = 'she have two cats'
  llm.enqueue({ kind: 'reply', text: REPLY })
  llm.enqueueGrammar(
    { kind: 'status', status: 500, message: 'boom' },
    { kind: 'grammar', corrected: 'she has two cats' },
  )
  const { app, page } = await start([said])
  await turn(page, said)

  const failed = page.getByTestId('converse-grammar-failed')
  await expect(failed).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('converse-transcript')).toContainText(REPLY)
  await expect(page.getByTestId('converse-error')).toHaveCount(0)
  await page.getByTestId('converse-grammar-retry').click()
  await expect(page.getByTestId('converse-grammar').locator('ins')).toContainText('has', {
    timeout: 20_000,
  })
  await expect(failed).toHaveCount(0)
  await app.close()
})

test('feedback is kept with the conversation when it is opened again', async () => {
  const said = 'yesterday I go home'
  llm.enqueueGrammar({ kind: 'grammar', corrected: 'yesterday I went home' })
  const { app, page } = await start([said])
  await turn(page, said)
  await expect(page.getByTestId('converse-grammar')).toBeVisible({ timeout: 20_000 })

  await page.getByTestId('converse-new').click()
  await expect(page.getByTestId('converse-grammar')).toHaveCount(0)
  await page.getByTestId('converse-history').getByRole('button').first().click()
  await expect(page.getByTestId('converse-grammar').locator('ins')).toContainText('went')
  expect(llm.grammarChecks).toHaveLength(1)
  await app.close()
})

test('turned off in Settings, nothing is checked and nothing is shown', async () => {
  const said = 'yesterday I go to the market'
  const { app, page } = await start([said], { grammarFeedback: false })
  await turn(page, said)
  await expect(page.getByTestId('converse-transcript')).toContainText(
    'That sounds great. What did you build today?',
    { timeout: 20_000 },
  )
  await page.waitForTimeout(500)
  expect(llm.grammarChecks).toHaveLength(0)
  await expect(page.getByTestId('converse-grammar-checking')).toHaveCount(0)
  await expect(page.getByTestId('converse-grammar-good')).toHaveCount(0)
  await app.close()
})
