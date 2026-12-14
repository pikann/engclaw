import Database from 'better-sqlite3'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { HistoryExport, type HistoryExportFile } from '@engclaw/ipc-contract'
import { AgentStore } from './agent'
import { DeckStore } from './deck'
import { GameProgressStore } from './game-progress'
import { HistoryStore } from './history'
import { migrate } from './migrations'
import { SettingsStore } from './settings-store'
import { SoundProgressStore } from './sound-progress'
import { SyncStore } from './sync'
import { TranslationStore } from './translations'
import { WritingStore } from './writing'
import { VideoStore } from './videos'
import { WordImageStore } from './word-images'

export interface Store {
  db: Database.Database
  history: HistoryStore
  game: GameProgressStore
  sounds: SoundProgressStore
  deck: DeckStore
  settings: SettingsStore
  videos: VideoStore
  wordImages: WordImageStore
  agent: AgentStore
  translations: TranslationStore
  writing: WritingStore
  /** The change journal and the sync positions (ENGC-285). */
  sync: SyncStore
  /** History plus game and sound progress, as written to the export file. */
  exportData(): HistoryExportFile
  /** Validates the whole file first, then imports attempts and merges progress (best of both). */
  importData(raw: unknown): { imported: number; skipped: number }
  /** Wipes attempts, game and sound progress, recordings, flashcards, cached videos and preferences (not downloaded models). */
  deleteAll(): void
}

export function openStore(dbPath: string): Store {
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  migrate(db)
  const audioDir = join(dirname(dbPath), 'audio')
  const history = new HistoryStore(db, audioDir)
  const game = new GameProgressStore(db)
  const sounds = new SoundProgressStore(db)
  const settings = new SettingsStore(db)
  const deck = new DeckStore(db)
  const videos = new VideoStore(db)
  const agent = new AgentStore(db)
  const translations = new TranslationStore(db)
  const writing = new WritingStore(db)
  const sync = new SyncStore(db)
  const wordImages = new WordImageStore(db, join(dirname(dbPath), 'word-images'), 50 * 1024 * 1024)
  return {
    db,
    history,
    game,
    sounds,
    deck,
    settings,
    videos,
    wordImages,
    agent,
    translations,
    writing,
    sync,
    exportData: () => ({
      ...history.export(),
      gameProgress: game.list(),
      soundProgress: sounds.list(),
    }),
    importData: (raw) => {
      const file = HistoryExport.parse(raw)
      return db.transaction(() => {
        const res = history.import(file)
        game.merge(file.gameProgress ?? [])
        sounds.merge(file.soundProgress ?? [])
        return res
      })()
    },
    deleteAll: () => {
      // This computer only: nothing is recorded, and the positions are forgotten, so a signed-in computer
      // pulls its data again instead of deleting it in the account. The caller asks about the cloud copy.
      sync.quietly(() => {
        history.clear()
        game.clear()
        sounds.clear()
        deck.clear()
        settings.clear()
        videos.clear()
        wordImages.clear()
        agent.clear()
        translations.clear()
        writing.clear()
      })
      sync.reset()
      rmSync(audioDir, { recursive: true, force: true })
    },
  }
}
