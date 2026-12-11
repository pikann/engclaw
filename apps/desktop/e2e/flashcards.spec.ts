import { expect, test, type Page } from '@playwright/test'
import { electron } from './electron'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'

const launch = () =>
  electron.launch({
    args: [
      join(__dirname, '..'),
      `--user-data-dir=${mkdtempSync(join(tmpdir(), 'engclaw-e2e-'))}`,
      ...(process.env['CI'] ? ['--no-sandbox'] : []),
    ],
  })

/** Opens a word page from the dictionary search and adds the word to the default set. */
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

test('Flashcards has its own sidebar entry and shows words added from the dictionary', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await addWord(page, 'accelerate')
  await page.getByTestId('nav-flashcards').click()
  await expect(page.getByTestId('nav-flashcards')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('flashcards-page')).toBeVisible()
  await expect(page.getByTestId('flashcard-word')).toHaveText('accelerate')
  // The Dictionary no longer has a Flashcards tab.
  await page.getByTestId('nav-dictionary').click()
  await expect(page.getByTestId('dictionary-tab-roots')).toBeVisible()
  await expect(page.getByTestId('dictionary-tab-flashcards')).toHaveCount(0)
  await app.close()
})

test('old Dictionary flashcard links open Flashcards without showing the Dictionary', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await expect(page.getByTestId('home')).toBeVisible()
  await page.evaluate(() => {
    const w = window as unknown as { sawDictionary: boolean }
    w.sawDictionary = false
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="dictionary-page"]')) w.sawDictionary = true
    }).observe(document.body, { childList: true, subtree: true })
    window.location.hash = '#/dictionary?section=flashcards&drill=3'
  })
  await expect(page.getByTestId('flashcards-page')).toBeVisible()
  expect(page.url()).toMatch(/#\/flashcards\?drill=3$/)
  expect(
    await page.evaluate(() => (window as unknown as { sawDictionary: boolean }).sawDictionary),
  ).toBe(false)
  await app.close()
})

async function newSet(page: Page, name: string) {
  await page.getByTestId('deck-set-new').click()
  await page.getByTestId('deck-set-name').fill(name)
  await page.getByTestId('deck-set-save').click()
  await expect(page.getByTestId('deck-set-dialog')).toHaveCount(0)
}

test('sets: create, add a word through the picker, study and manage the set', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await page.getByTestId('nav-flashcards').click()
  await expect(page.getByTestId('deck-empty')).toBeVisible()
  await newSet(page, 'Travel')
  await expect(page.getByTestId('deck-sets')).toContainText('Travel')
  // The new set is opened and stays selected once the list refreshes.
  const travel = page.getByTestId('deck-sets').getByRole('button', { name: /Travel/ })
  await expect(travel).toHaveAttribute('aria-current', 'true')
  await page.waitForTimeout(300)
  await expect(travel).toHaveAttribute('aria-current', 'true')

  // The picker puts the word in Travel and remembers it for the next word.
  await page.getByTestId('nav-dictionary').click()
  await page.getByTestId('dictionary-search').fill('accelerate')
  await page
    .getByTestId('dictionary-results')
    .getByRole('option', { name: 'accelerate', exact: true })
    .click()
  await page.getByTestId('word-page').getByTestId('deck-set-picker').click()
  await page.getByRole('menuitem', { name: 'Travel' }).click()
  await expect(page.getByTestId('word-page').getByTestId('deck-toggle')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await addWord(page, 'inspect')

  await page.getByTestId('nav-flashcards').click()
  await expect(travel).toContainText('2 cards')
  await travel.click()
  await expect(page.getByTestId('flashcard-word')).toBeVisible()
  // Keyboard: Space shows the answer, 3 grades it Good.
  const first = await page.getByTestId('flashcard-word').textContent()
  // The key listener comes with the card, so try again if the first press beat it.
  await expect(async () => {
    await page.keyboard.press('Space')
    await expect(page.getByTestId('grade-buttons')).toBeVisible({ timeout: 1000 })
  }).toPass()
  await page.keyboard.press('3')
  await expect(page.getByTestId('flashcard-word')).not.toHaveText(first!)

  // Copy one card to My words, then remove both from Travel: only the uncopied one needs asking.
  await page.getByTestId('deck-tab-cards').click()
  await page.getByTestId('deck-cards-list').getByRole('checkbox', { name: 'accelerate' }).check()
  await page.getByTestId('deck-cards-copy').click()
  await page.getByRole('menuitem', { name: 'My words' }).click()
  await expect(page.getByTestId('deck-cards-notice')).toContainText('Copied 1 card')
  await page.getByTestId('deck-cards-select-all').check()
  await page.getByTestId('deck-cards-remove').click()
  await expect(page.getByTestId('deck-cards-confirm')).toContainText('1 card is in no other set')
  await page.getByTestId('deck-cards-confirm-delete').click()
  await expect(page.getByTestId('deck-cards-empty')).toBeVisible()
  await expect(
    page.getByTestId('deck-sets').getByRole('button', { name: /My words/ }),
  ).toContainText('1 card')

  // Deleting the empty set asks first, and deletes no cards.
  await page.getByTestId('deck-set-delete-open').click()
  await expect(page.getByTestId('deck-set-delete-body')).toContainText('no card is deleted')
  await page.getByTestId('deck-set-delete-confirm').click()
  await expect(page.getByTestId('deck-sets')).not.toContainText('Travel')
  await app.close()
})

test('deleting a set names the cards that are only in it and can keep them', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await page.getByTestId('nav-flashcards').click()
  await newSet(page, 'Science')
  await page.getByTestId('nav-dictionary').click()
  await page.getByTestId('dictionary-search').fill('accelerate')
  await page
    .getByTestId('dictionary-results')
    .getByRole('option', { name: 'accelerate', exact: true })
    .click()
  await page.getByTestId('word-page').getByTestId('deck-set-picker').click()
  await page.getByRole('menuitem', { name: 'Science' }).click()
  await page.getByTestId('nav-flashcards').click()
  await page
    .getByTestId('deck-sets')
    .getByRole('button', { name: /Science/ })
    .click()
  await page.getByTestId('deck-set-delete-open').click()
  await expect(page.getByTestId('deck-set-delete-body')).toContainText('1 card is in no other set')
  await page.getByTestId('deck-set-delete-keep').click()
  await expect(
    page.getByTestId('deck-sets').getByRole('button', { name: /My words/ }),
  ).toContainText('1 card')
  await app.close()
})

test('cards made by hand: idioms with a meaning, edits, duplicates and the length limit', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await page.getByTestId('nav-flashcards').click()
  await expect(page.getByTestId('deck-empty')).toBeVisible()

  // An empty deck still offers a new card; several words suggest a phrase, the kind can change.
  await page.getByTestId('deck-card-new').click()
  await page.getByTestId('deck-card-text').fill('  break   the ice ')
  await expect(page.getByTestId('deck-card-kind')).toContainText('Phrase')
  await page.getByTestId('deck-card-kind').click()
  await page.getByRole('option', { name: 'Idiom' }).click()
  await page.getByTestId('deck-card-meaning').fill('to make people feel relaxed')
  await page.getByTestId('deck-card-save').click()
  await expect(page.getByTestId('deck-card-dialog')).toHaveCount(0)

  // It reviews with its meaning on the back.
  await expect(page.getByTestId('flashcard-word')).toHaveText('break the ice')
  await page.getByTestId('flashcard-show').click()
  await expect(page.getByTestId('flashcard-meaning')).toHaveText('to make people feel relaxed')

  // In the list with its kind; editing keeps it one card.
  await page.getByTestId('deck-tab-cards').click()
  const list = page.getByTestId('deck-cards-list')
  await expect(list).toContainText('Idiom')
  await list.getByTestId('deck-card-edit').click()
  await page.getByTestId('deck-card-meaning').fill('to start a conversation')
  await page.getByTestId('deck-card-save').click()
  await expect(list).toContainText('to start a conversation')
  await expect(list.locator('li')).toHaveCount(1)

  // The same idiom for another set reuses the card.
  await newSet(page, 'Small talk')
  await page.getByTestId('deck-tab-cards').click()
  await page.getByTestId('deck-card-new').click()
  await page.getByTestId('deck-card-text').fill('Break the ice')
  await page.getByTestId('deck-card-kind').click()
  await page.getByRole('option', { name: 'Idiom' }).click()
  await page.getByTestId('deck-card-save').click()
  await expect(page.getByTestId('deck-card-duplicate')).toContainText('My words')
  await page.getByTestId('deck-card-add-existing').click()
  await expect(page.getByTestId('deck-card-dialog')).toHaveCount(0)
  await expect(page.getByTestId('deck-cards-list')).toContainText('to start a conversation')

  // Over 120 characters: told why, and it can't be saved.
  await page.getByTestId('deck-card-new').click()
  await page.getByTestId('deck-card-text').fill('word '.repeat(30))
  await expect(page.getByTestId('deck-card-dialog').getByRole('alert')).toContainText(
    'at most 120 characters',
  )
  await expect(page.getByTestId('deck-card-save')).toBeDisabled()
  await app.close()
})

/** A stand-in AI provider: writes two examples, numbered by the call, so a rewrite shows. */
let server: Server
let baseUrl: string
let calls = 0
test.beforeAll(async () => {
  server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      calls++
      const { messages } = JSON.parse(body) as { messages: { content: string }[] }
      const [system, user] = [messages[0]!.content, messages[1]!.content]
      const send = (content: unknown) => {
        if (response.destroyed) return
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
                message: { role: 'assistant', content: JSON.stringify(content) },
              },
            ],
          }),
        )
      }
      if (system.startsWith('You make flashcard sets')) {
        if (user.includes('weapons')) return send({ refused: true })
        const card = (text: string, kind: string, meaning: string) => ({
          text,
          kind,
          meaning,
          example: `An example with ${text}.`,
          exampleTranslation: 'Một ví dụ.',
        })
        const first = !user.includes('Leave out')
        const items = first
          ? [
              card('walk me through', 'phrase', 'giải thích từng bước'),
              card('deadline', 'word', 'hạn chót'),
              card('break the ice', 'idiom', 'làm quen'),
            ]
          : [card('deadline', 'word', 'hạn chót'), card('soft skills', 'phrase', 'kỹ năng mềm')]
        const reply = { name: 'IT interview', description: 'For a developer job', items }
        return setTimeout(() => send(reply), user.includes('slowly') ? 5000 : 0)
      }
      send({
        examples: [
          {
            text: `They broke the ice with a game (${calls}).`,
            highlight: 'broke the ice',
            translation: `Họ làm quen bằng một trò chơi (${calls}).`,
            note: 'Informal.',
          },
          { text: `Let's Break the ice now (${calls}).`, translation: 'Làm quen nào.' },
        ],
      })
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
})
test.afterAll(() => void server.close())

test('AI examples: no provider, write, highlight, keep own examples on rewrite, delete', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await page.getByTestId('nav-flashcards').click()
  await page.getByTestId('deck-card-new').click()
  await page.getByTestId('deck-card-text').fill('break the ice')
  await page.getByTestId('deck-card-kind').click()
  await page.getByRole('option', { name: 'Idiom' }).click()
  await page.getByTestId('deck-card-save').click()
  await page.getByTestId('flashcard-show').click()

  // Without a provider, it says what to do and the card still reviews.
  await page.getByTestId('examples-write').click()
  await expect(page.getByTestId('card-examples').getByRole('alert')).toContainText(
    'Set up an AI provider',
  )
  await expect(page.getByTestId('grade-buttons')).toBeVisible()

  await useProvider(page)
  await page.getByTestId('examples-write').click()
  const examples = page.getByTestId('example')
  await expect(examples).toHaveCount(2)
  await expect(examples.first().locator('mark')).toHaveText('broke the ice')
  // Without words named, the card text is found in any case.
  await expect(examples.nth(1).locator('mark')).toHaveText('Break the ice')
  await expect(examples.first()).toContainText('Informal.')
  await expect(examples.first().getByTestId('example-hear')).toBeVisible()
  await expect(page.getByTestId('examples-write')).toHaveText('Write new examples')

  // In the editor: add an example of your own, then rewrite: only the AI ones change.
  await page.getByTestId('deck-tab-cards').click()
  await page.getByTestId('deck-card-edit').click()
  const dialog = page.getByTestId('deck-card-dialog')
  await dialog.getByTestId('example-own').fill('We broke the ice over coffee.')
  await dialog.getByTestId('example-add').click()
  await expect(dialog.getByTestId('example')).toHaveCount(3)
  await dialog.getByTestId('examples-write').click()
  await expect(dialog.getByTestId('example').first()).toContainText('We broke the ice over coffee.')
  await expect(dialog.getByTestId('example').nth(1)).toContainText('(2)')
  await expect(dialog.getByTestId('example')).toHaveCount(3)

  // Any example can be deleted.
  await dialog.getByRole('button', { name: /Delete the example “We broke/ }).click()
  await expect(dialog.getByTestId('example')).toHaveCount(2)
  await expect(dialog).not.toContainText('over coffee')
  await app.close()
})

test('dictionary words: AI examples on request, not saved', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await page.getByTestId('nav-dictionary').click()
  await page.getByTestId('dictionary-search').fill('accel')
  await expect(
    page.getByTestId('dictionary-results').getByRole('option', { name: 'accelerate', exact: true }),
  ).toBeVisible()
  await page.getByTestId('dictionary-search').press('Enter')
  await expect(page.getByRole('heading', { name: 'accelerate', level: 2 })).toBeVisible()
  const section = page.getByTestId('dict-examples')
  await expect(section.getByTestId('example')).toHaveCount(0)

  await section.getByTestId('dict-examples-write').click()
  await expect(section.getByRole('alert')).toContainText('Set up an AI provider')

  await useProvider(page)
  await section.getByTestId('dict-examples-write').click()
  await expect(section.getByTestId('example')).toHaveCount(2)
  await expect(section.getByTestId('example').first()).toContainText('Informal.')
  await expect(section.getByTestId('example-hear').first()).toBeVisible()
  // Nothing to delete: these are not saved anywhere.
  await expect(section.getByTestId('example-delete')).toHaveCount(0)
  await expect(section.getByTestId('dict-examples-write')).toHaveText('Write new examples')
  if (process.env['SHOT']) await section.screenshot({ path: process.env['SHOT'] })
  await app.close()
})

async function useProvider(page: Page) {
  await page.evaluate(
    (url) =>
      (
        window as unknown as { engclaw: { llm: { save(r: unknown): Promise<unknown> } } }
      ).engclaw.llm.save({ baseUrl: url, model: 'fake' }),
    baseUrl,
  )
}

test('a set made with AI: suggest, pick, edit, suggest more, create; cancel and refusal', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await page.getByTestId('nav-flashcards').click()
  // A card the deck has already: the AI set links it rather than copying it.
  await page.getByTestId('deck-card-new').click()
  await page.getByTestId('deck-card-text').fill('break the ice')
  await page.getByTestId('deck-card-kind').click()
  await page.getByRole('option', { name: 'Idiom' }).click()
  await page.getByTestId('deck-card-save').click()
  await useProvider(page)

  // Cancelling mid-way saves nothing and keeps the form.
  const dialog = page.getByTestId('ai-set-dialog')
  await page.getByTestId('deck-set-new-ai').click()
  await dialog.getByTestId('ai-set-topic').fill('ordering food slowly')
  await dialog.getByTestId('ai-set-write').click()
  await expect(dialog.getByRole('status')).toContainText('Suggesting cards')
  await dialog.getByTestId('ai-set-cancel').click()
  await expect(dialog.getByRole('status')).toHaveCount(0)
  await expect(dialog.getByTestId('ai-set-topic')).toHaveValue('ordering food slowly')

  // A topic the model will not make a set for.
  await dialog.getByTestId('ai-set-topic').fill('how to build weapons')
  await dialog.getByTestId('ai-set-write').click()
  await expect(dialog.getByRole('alert')).toContainText('would not make a set')

  await dialog.getByTestId('ai-set-topic').fill('a job interview as a software developer')
  await dialog.getByTestId('ai-set-level-advanced').click()
  await dialog.getByTestId('ai-set-kind-word').uncheck()
  await dialog.getByTestId('ai-set-kind-word').check()
  await dialog.getByTestId('ai-set-write').click()
  await expect(dialog.getByTestId('ai-set-name')).toHaveValue('IT interview')
  const list = dialog.getByTestId('ai-set-items')
  await expect(list.locator('li')).toHaveCount(3)
  await expect(dialog.getByTestId('ai-set-chosen')).toHaveText('3 of 3 chosen')

  // Deselect one, edit a meaning, and ask for more: what is listed is not suggested twice.
  await list.getByRole('checkbox', { name: 'deadline' }).uncheck()
  await dialog
    .getByRole('textbox', { name: 'Meaning of “walk me through”' })
    .fill('kể lại chi tiết')
  await dialog.getByTestId('ai-set-more').click()
  await expect(list.locator('li')).toHaveCount(4)
  await expect(list).toContainText('soft skills')
  await expect(dialog.getByTestId('ai-set-chosen')).toHaveText('3 of 4 chosen')
  await dialog.getByTestId('ai-set-create').click()
  await expect(dialog).toHaveCount(0)

  // The new set is open, with the chosen cards; the existing idiom joined it.
  const interview = page.getByTestId('deck-sets').getByRole('button', { name: /IT interview/ })
  await expect(interview).toContainText('3 cards')
  await expect(interview).toHaveAttribute('aria-current', 'true')
  await page.getByTestId('deck-tab-cards').click()
  const cards = page.getByTestId('deck-cards-list')
  await expect(cards).toContainText('kể lại chi tiết')
  await expect(cards).not.toContainText('deadline')
  await expect(
    page.getByTestId('deck-sets').getByRole('button', { name: /My words/ }),
  ).toContainText('1 card')
  await app.close()
})

test('cards move one at a time or together, from a set or from All cards', async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await addWord(page, 'accelerate')
  await addWord(page, 'inspect')
  await page.getByTestId('nav-flashcards').click()
  const sets = page.getByTestId('deck-sets')
  const list = page.getByTestId('deck-cards-list')
  const notice = page.getByTestId('deck-cards-notice')

  // One card from its row, into a set made on the way.
  await sets.getByRole('button', { name: /My words/ }).click()
  await page.getByTestId('deck-tab-cards').click()
  await list.getByRole('button', { name: 'Move “accelerate” to another set' }).click()
  await page.getByTestId('deck-move-new').click()
  await page.getByTestId('deck-set-name').fill('Travel')
  await page.getByTestId('deck-set-save').click()
  await expect(page.getByTestId('deck-set-dialog')).toHaveCount(0)
  await expect(notice).toContainText('Moved 1 card to “Travel”')
  await expect(list).not.toContainText('accelerate')
  await expect(sets.getByRole('button', { name: /Travel/ })).toContainText('1 card')

  // Several cards from All cards: each ends up in the chosen set only.
  await sets.getByRole('button', { name: /All cards/ }).click()
  await page.getByTestId('deck-cards-select-all').check()
  await page.getByTestId('deck-cards-move').click()
  await page.getByRole('menuitem', { name: 'Travel' }).click()
  await expect(notice).toContainText('Moved 1 card to “Travel”')
  await expect(sets.getByRole('button', { name: /Travel/ })).toContainText('2 cards')
  await expect(sets.getByRole('button', { name: /My words/ })).toContainText('0 cards')

  // And one back from its row.
  await list.getByRole('button', { name: 'Move “inspect” to another set' }).click()
  await page.getByRole('menuitem', { name: 'My words' }).click()
  await expect(sets.getByRole('button', { name: /My words/ })).toContainText('1 card')
  await expect(sets.getByRole('button', { name: /Travel/ })).toContainText('1 card')
  await app.close()
})
