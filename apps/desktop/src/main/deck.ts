import { app, BrowserWindow, dialog } from 'electron'
import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { findWordId, getWord, rootFamilyWords, rootMastery } from '@engclaw/dictionary'
import {
  IPC,
  type DeckCard,
  type DeckSetExportResult,
  type DeckSetImportOpenResult,
  type LearningFileResult,
  type TextFileResult,
} from '@engclaw/ipc-contract'
import { buildQuiz } from './deck-quiz'
import {
  CSV_MAX_BYTES,
  CsvError,
  cardsToCsv,
  csvToCards,
  exportProblem,
  fileNameForSet,
  setNameFromFile,
  type CsvCard,
} from './flashcard-csv'
import { t } from './i18n'
import { handle } from './ipc'
import { mergeExamples, type ExampleWriter } from './llm/flashcard-examples'
import type { SetWriter } from './llm/flashcard-set'
import type { Store } from './store'

const QUIZ_LENGTH = 10
/** Skipped rows listed in an import preview; the rest are only counted. */
const SKIPPED_SHOWN = 20

/** Cards the English dictionary knows about: word cards in English. */
const englishWords = (cards: DeckCard[]): DeckCard[] =>
  cards.filter((c) => c.kind === 'word' && c.language === 'en')

/** Registers the flashcard channels on top of the app store and the read-only dictionary. */
export function registerDeckHandlers(
  store: Store,
  dictionary: () => Database.Database,
  ai?: { writer: ExampleWriter; setWriter: SetWriter; appLanguage: () => string },
): void {
  const limits = () => {
    const s = store.settings.get()
    return { newPerDay: s.newCardsPerDay, reviewsPerDay: s.reviewsPerDay }
  }
  const familyWords = (rootId?: number): string[] | undefined =>
    rootId === undefined ? undefined : rootFamilyWords(dictionary(), rootId)

  handle(IPC.deckAdd, (req) => {
    const db = dictionary()
    const words = 'rootId' in req ? rootFamilyWords(db, req.rootId) : req.words
    const known = words.filter((w) => findWordId(db, w) !== null)
    const res = store.deck.add(known, req.setId)
    return { added: res.added, skipped: res.skipped + (words.length - known.length) }
  })
  handle(IPC.deckRemove, ({ word }) => store.deck.remove(word))
  handle(IPC.deckHas, ({ words }) => store.deck.has(words))

  handle(IPC.deckNext, (req) => {
    const scope = { words: familyWords(req?.rootId), setId: req?.setId, drill: req?.drill }
    const card = store.deck.next(limits(), scope)
    if (!card) return null
    const db = dictionary()
    const id = card.kind === 'word' && card.language === 'en' ? findWordId(db, card.text) : null
    const entry = id === null ? null : getWord(db, id)
    return { card, entry, remaining: store.deck.remaining(limits(), scope) }
  })
  handle(IPC.deckReview, ({ id, grade }) => store.deck.review(id, grade))

  handle(IPC.deckStats, (req) => {
    const counts = store.deck.stats(req?.setId)
    const words = englishWords(store.deck.cards(req?.setId)).map((c) => c.text)
    return { ...counts, roots: rootMastery(dictionary(), words, store.deck.matureWords()) }
  })

  handle(IPC.deckQuiz, (req) =>
    buildQuiz(
      dictionary(),
      store.deck.cards(req?.setId),
      req?.count ?? QUIZ_LENGTH,
      Math.random,
      store.deck.cards(),
    ),
  )
  handle(IPC.deckQuizAnswer, ({ id, correct }) => {
    store.deck.recordQuiz(id, correct)
    return null
  })

  handle(IPC.deckSets, () => store.deck.sets())
  handle(IPC.deckSetCreate, (req) => store.deck.createSet(req))
  handle(IPC.deckSetUpdate, ({ id, name, description }) =>
    store.deck.renameSet(id, name, description),
  )
  handle(IPC.deckSetOrphans, ({ id }) => store.deck.orphansOf(id))
  handle(IPC.deckSetDelete, ({ id, deleteOrphans }) => store.deck.deleteSet(id, { deleteOrphans }))
  handle(IPC.deckCards, (req) => store.deck.cards(req?.setId))
  handle(IPC.deckCardsMove, ({ ids, from, to }) => store.deck.moveCards(ids, from, to))
  handle(IPC.deckCardsCopy, ({ ids, setId }) => store.deck.addToSet(ids, setId))
  handle(IPC.deckCardRemove, ({ id, setId, deleteIfLast }) => {
    if (setId === undefined) return store.deck.deleteCard(id) ? 'deleted' : 'absent'
    return store.deck.removeFromSet(id, setId, { deleteIfLast })
  })
  handle(IPC.deckCardAdd, ({ language, ...card }) =>
    store.deck.addCard({ ...card, language: language ?? store.settings.get().learningLanguage }),
  )
  handle(IPC.deckCardUpdate, ({ id, ...patch }) => store.deck.updateCard(id, patch))
  handle(IPC.deckExamples, async ({ requestId, cardId, count, context }) => {
    const card = store.deck.card(cardId)
    if (!card) return { ok: false, code: 'NOT_FOUND' }
    if (!ai) return { ok: false, code: 'NO_PROVIDER' }
    const result = await ai.writer.run({
      requestId,
      card,
      appLanguage: ai.appLanguage(),
      count,
      context,
    })
    if (!result.ok) return result
    // The card may have changed (or gone) while the model was writing.
    const now = store.deck.card(cardId)
    if (!now) return { ok: false, code: 'NOT_FOUND' }
    const examples = mergeExamples(now.examples, result.examples)
    return { ok: true, card: store.deck.updateCard(cardId, { examples }) }
  })
  handle(IPC.deckExamplesCancel, ({ requestId }) => {
    ai?.writer.cancel(requestId)
    return null
  })
  handle(IPC.dictionaryExamples, async ({ requestId, word, language, meaning }) => {
    if (!ai) return { ok: false, code: 'NO_PROVIDER' }
    return ai.writer.run({
      requestId,
      card: { text: word, kind: 'word', language, meaning: meaning ?? null },
      appLanguage: ai.appLanguage(),
    })
  })
  handle(IPC.dictionaryExamplesCancel, ({ requestId }) => {
    ai?.writer.cancel(requestId)
    return null
  })
  handle(IPC.deckSetGenerate, (request) =>
    ai
      ? ai.setWriter.run({
          ...request,
          appLanguage: ai.appLanguage(),
          learning: store.settings.get().learningLanguage,
        })
      : { ok: false, code: 'NO_PROVIDER' },
  )
  handle(IPC.deckSetGenerateCancel, ({ requestId }) => {
    ai?.setWriter.cancel(requestId)
    return null
  })
  handle(IPC.deckSetFromItems, ({ name, description, items }) => {
    const language = store.settings.get().learningLanguage
    return store.deck.createSetWithCards(
      { name, description, source: 'ai' },
      items.map((item) => ({
        text: item.text,
        kind: item.kind,
        language,
        meaning: item.meaning,
        examples: item.example
          ? [
              {
                text: item.example,
                translation: item.exampleTranslation,
                source: 'ai' as const,
              },
            ]
          : [],
      })),
    )
  })
  handle(IPC.deckGameProgress, ({ setId }) => store.deck.gameProgress(setId))
  handle(IPC.deckGameRecord, ({ setId, cardId, ...result }) => {
    const recorded = store.deck.recordGame(setId, cardId, result)
    const reviewed = store.settings.get().gamePassReviews
    if (reviewed) store.deck.review(cardId, 'good')
    return { ...recorded, reviewed }
  })
  handle(IPC.deckCardFind, ({ text, kind, language }) =>
    store.deck.findCard(text, kind, language ?? store.settings.get().learningLanguage),
  )

  const parent = (e: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender)
  const filters = (): Electron.FileFilter[] => [{ name: 'JSON', extensions: ['json'] }]

  handle(IPC.deckExport, async (_req, event): Promise<LearningFileResult> => {
    const win = parent(event)
    const options: Electron.SaveDialogOptions = {
      title: t('dialog.exportLearning'),
      defaultPath: join(app.getPath('documents'), 'engclaw-learning-v2.json'),
      filters: filters(),
    }
    const res = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)
    if (res.canceled || !res.filePath) return { status: 'cancelled' }
    try {
      const file = store.deck.export()
      await writeFile(res.filePath, JSON.stringify(file))
      return { status: 'exported', count: file.cards.length, path: res.filePath }
    } catch (e) {
      return { status: 'error', message: e instanceof Error ? e.message : String(e) }
    }
  })

  handle(IPC.deckImport, async (_req, event): Promise<LearningFileResult> => {
    const win = parent(event)
    const options: Electron.OpenDialogOptions = {
      title: t('dialog.importLearning'),
      properties: ['openFile'],
      filters: filters(),
    }
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    const picked = res.filePaths[0]
    if (res.canceled || !picked) return { status: 'cancelled' }
    try {
      const raw: unknown = JSON.parse(await readFile(picked, 'utf8'))
      const db = dictionary()
      return {
        status: 'imported',
        ...store.deck.import(raw, (word) => findWordId(db, word) !== null),
      }
    } catch (e) {
      return { status: 'error', message: e instanceof Error ? e.message : String(e) }
    }
  })

  handle(IPC.deckSetExport, async ({ id }, event): Promise<DeckSetExportResult> => {
    const set = store.deck.set(id)
    const cards = store.deck.cards(id)
    const csv = cardsToCsv(cards)
    // Checked before asking where to save: a file the importer refuses is no use to a friend.
    const problem = exportProblem(cards.length, csv)
    if (problem) return { status: 'tooBig', code: problem }
    const win = parent(event)
    const options: Electron.SaveDialogOptions = {
      title: t('dialog.exportSet'),
      defaultPath: join(app.getPath('documents'), fileNameForSet(set.name)),
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    }
    const res = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)
    if (res.canceled || !res.filePath) return { status: 'cancelled' }
    try {
      await writeFile(res.filePath, csv, 'utf8')
      return { status: 'exported', count: cards.length, path: res.filePath }
    } catch (e) {
      return { status: 'error', message: e instanceof Error ? e.message : String(e) }
    }
  })

  // The file being imported, kept here between the preview and the save so the renderer never
  // sends cards back. Only the latest one: opening another file replaces it.
  let pending: { token: string; cards: CsvCard[] } | null = null

  handle(IPC.deckSetImportOpen, async (_req, event): Promise<DeckSetImportOpenResult> => {
    const win = parent(event)
    const options: Electron.OpenDialogOptions = {
      title: t('dialog.importSet'),
      properties: ['openFile'],
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    }
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    const picked = res.filePaths[0]
    if (res.canceled || !picked) return { status: 'cancelled' }
    pending = null
    let text: string
    try {
      if ((await stat(picked)).size > CSV_MAX_BYTES) return { status: 'error', code: 'TOO_LARGE' }
      text = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(picked))
    } catch (e) {
      return { status: 'error', code: e instanceof TypeError ? 'NOT_TEXT' : 'READ_FAILED' }
    }
    try {
      const read = csvToCards(text, store.settings.get().learningLanguage)
      // Rows that are all invalid still get the preview, which says why each was left out.
      if (read.cards.length === 0 && read.skipped.length === 0)
        return { status: 'error', code: 'EMPTY' }
      const token = randomUUID()
      pending = { token, cards: read.cards }
      return {
        status: 'preview',
        token,
        name: setNameFromFile(basename(picked)) || t('dialog.importedSetName'),
        cards: read.cards.length,
        ...store.deck.importPreview(read.cards),
        duplicates: read.duplicates,
        skipped: read.skipped.slice(0, SKIPPED_SHOWN),
        skippedTotal: read.skipped.length,
      }
    } catch (e) {
      if (e instanceof CsvError) return { status: 'error', code: e.code }
      throw e
    }
  })

  handle(IPC.deckSetImportSave, ({ token, name }) => {
    if (!pending || pending.token !== token) throw new Error('The file is no longer open')
    if (pending.cards.length === 0) throw new Error('The file has no cards to import')
    const { cards } = pending
    pending = null
    return store.deck.importSet(name, cards)
  })

  handle(IPC.transcriptExport, async (req, event): Promise<TextFileResult> => {
    const win = parent(event)
    const name =
      basename(req.fileName)
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .trim() || 'transcript.txt'
    const options: Electron.SaveDialogOptions = {
      title: t('dialog.exportTranscript'),
      defaultPath: join(app.getPath('documents'), name),
      filters: [{ name: 'Text', extensions: ['txt'] }],
    }
    const res = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options)
    if (res.canceled || !res.filePath) return { status: 'cancelled' }
    try {
      await writeFile(res.filePath, req.text, 'utf8')
      return { status: 'saved', path: res.filePath }
    } catch (e) {
      return { status: 'error', message: e instanceof Error ? e.message : String(e) }
    }
  })
}
