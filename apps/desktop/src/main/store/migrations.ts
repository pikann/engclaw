import type Database from 'better-sqlite3'

/**
 * Append-only list of schema migrations. A migration's version is its 1-based position; the
 * applied version lives in SQLite's `user_version` pragma. Never edit or reorder shipped entries.
 */
export const MIGRATIONS: readonly string[] = [
  `CREATE TABLE attempts (
     id          TEXT PRIMARY KEY,
     created_at  INTEGER NOT NULL,
     mode        TEXT NOT NULL CHECK (mode IN ('sentence', 'free')),
     text        TEXT NOT NULL,
     language    TEXT NOT NULL,
     score       REAL NOT NULL,
     errors      TEXT NOT NULL,
     has_audio   INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX attempts_created_at ON attempts (created_at DESC);
   CREATE TABLE settings (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );`,
  `CREATE TABLE videos (
     video_id        TEXT PRIMARY KEY,
     title           TEXT NOT NULL,
     duration_sec    REAL NOT NULL,
     caption_tracks  TEXT NOT NULL,
     fetched_at      INTEGER NOT NULL,
     last_opened_at  INTEGER
   );
   CREATE INDEX videos_last_opened ON videos (last_opened_at DESC);
   CREATE TABLE transcripts (
     video_id    TEXT NOT NULL,
     lang        TEXT NOT NULL,
     cues        TEXT NOT NULL,
     fetched_at  INTEGER NOT NULL,
     PRIMARY KEY (video_id, lang)
   );`,
  `ALTER TABLE videos ADD COLUMN sentence_settings TEXT;`,
  `CREATE TABLE transcript_ipa (
     video_id  TEXT NOT NULL,
     text      TEXT NOT NULL,
     words     TEXT NOT NULL,
     PRIMARY KEY (video_id, text)
   );`,
  `ALTER TABLE attempts ADD COLUMN video_id TEXT;
   ALTER TABLE attempts ADD COLUMN segment_index INTEGER;
   CREATE INDEX attempts_video ON attempts (video_id, segment_index);`,
  `CREATE TABLE contours (
     video_id  TEXT NOT NULL,
     start_ms  INTEGER NOT NULL,
     end_ms    INTEGER NOT NULL,
     f0        TEXT NOT NULL,
     energy    TEXT NOT NULL,
     frame_sec REAL NOT NULL,
     PRIMARY KEY (video_id, start_ms, end_ms)
   );`,
  // Contours extracted with the old pitch range can be empty; they are re-extracted on demand.
  `DELETE FROM contours;`,
  `CREATE TABLE segment_prosody (
     video_id  TEXT NOT NULL,
     start_ms  INTEGER NOT NULL,
     end_ms    INTEGER NOT NULL,
     text      TEXT NOT NULL,
     version   INTEGER NOT NULL,
     result    TEXT NOT NULL,
     PRIMARY KEY (video_id, start_ms, end_ms, text, version)
   );`,
  // Flashcard deck. Cards are keyed by dictionary word text (the dictionary ships separately).
  `CREATE TABLE card (
     word              TEXT PRIMARY KEY,
     ease              REAL NOT NULL,
     interval          INTEGER NOT NULL,
     repetitions       INTEGER NOT NULL,
     lapses            INTEGER NOT NULL,
     due               INTEGER NOT NULL,
     added_at          INTEGER NOT NULL,
     last_reviewed_at  INTEGER
   );
   CREATE INDEX card_due ON card (due);
   CREATE TABLE review_log (
     id             INTEGER PRIMARY KEY AUTOINCREMENT,
     word           TEXT NOT NULL,
     reviewed_at    INTEGER NOT NULL,
     grade          INTEGER NOT NULL CHECK (grade BETWEEN 1 AND 5),
     prev_interval  INTEGER NOT NULL,
     is_new         INTEGER NOT NULL,
     UNIQUE (word, reviewed_at)
   );
   CREATE INDEX review_log_time ON review_log (reviewed_at);
   CREATE TABLE quiz_log (
     id           INTEGER PRIMARY KEY AUTOINCREMENT,
     word         TEXT NOT NULL,
     answered_at  INTEGER NOT NULL,
     correct      INTEGER NOT NULL
   );`,
  // Wikimedia illustrations: metadata here, thumbnail bytes on disk. `file` is null for a cached "no image".
  `CREATE TABLE word_image (
     word        TEXT PRIMARY KEY,
     file        TEXT,
     mime        TEXT,
     author      TEXT,
     license     TEXT,
     license_url TEXT,
     page_url    TEXT,
     fetched_at  INTEGER NOT NULL,
     last_used   INTEGER NOT NULL
   );`,
  // Earlier builds rejected every thumbnail host and cached "no image" for all words; drop those entries.
  `DELETE FROM word_image WHERE file IS NULL;`,
  // Pronunciation game: one row per passed chapter (by its 1-based global order). Stars and scores only improve.
  `CREATE TABLE game_progress (
     chapter_order    INTEGER PRIMARY KEY CHECK (chapter_order >= 1),
     stars            INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 3),
     avg_score        REAL NOT NULL,
     best_score       REAL NOT NULL,
     attempts         INTEGER NOT NULL,
     first_passed_at  INTEGER NOT NULL,
     last_passed_at   INTEGER NOT NULL
   );`,
  // AI agent conversations: user and assistant turns only; tool traffic is not persisted.
  `CREATE TABLE agent_conversation (
     id          TEXT PRIMARY KEY,
     created_at  INTEGER NOT NULL,
     updated_at  INTEGER NOT NULL
   );
   CREATE TABLE agent_message (
     id               INTEGER PRIMARY KEY AUTOINCREMENT,
     conversation_id  TEXT NOT NULL REFERENCES agent_conversation(id) ON DELETE CASCADE,
     role             TEXT NOT NULL CHECK (role IN ('user','assistant')),
     text             TEXT NOT NULL,
     created_at       INTEGER NOT NULL
   );
   CREATE INDEX agent_message_conv ON agent_message (conversation_id, id);`,
  // Explanation cards shown with an assistant reply, stored as validated JSON.
  `ALTER TABLE agent_message ADD COLUMN cards TEXT NOT NULL DEFAULT '[]';`,
  // Reference contours from the previous pitch tracker (pYIN) must not be compared with SwiftF0
  // ones; they are re-extracted on demand.
  `DELETE FROM contours;`,
  // IPA learning: one row per passed sound chapter. Stars and scores only improve.
  `CREATE TABLE sound_progress (
     sound_id         TEXT PRIMARY KEY,
     stars            INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 3),
     avg_score        REAL NOT NULL,
     best_score       REAL NOT NULL,
     attempts         INTEGER NOT NULL,
     first_passed_at  INTEGER NOT NULL,
     last_passed_at   INTEGER NOT NULL
   );`,
  `CREATE TABLE translation (
     id          TEXT PRIMARY KEY,
     created_at  INTEGER NOT NULL,
     text        TEXT NOT NULL,
     context     TEXT NOT NULL,
     source      TEXT NOT NULL,
     target      TEXT NOT NULL,
     result      TEXT NOT NULL
   );`,
  `ALTER TABLE attempts ADD COLUMN voice TEXT;`,
  // Converse: the marked words of a spoken message, and whether the learner corrected it.
  `ALTER TABLE agent_message ADD COLUMN speech TEXT;`,
  // Translate: analyses are kept next to translations (ENGC-266).
  `ALTER TABLE translation ADD COLUMN kind TEXT NOT NULL DEFAULT 'translation';`,
  // Flashcard sets (ENGC-269): cards get an id, a kind and their own content, and belong to one or
  // more sets. Every existing card, with its SM-2 state, moves into the default set ("My words").
  // The logs keep their `word` (the card text when reviewed) and gain the card id.
  `CREATE TABLE deck_set (
     id           INTEGER PRIMARY KEY AUTOINCREMENT,
     name         TEXT NOT NULL,
     description  TEXT NOT NULL DEFAULT '',
     source       TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai')),
     is_default   INTEGER NOT NULL DEFAULT 0,
     created_at   INTEGER NOT NULL,
     updated_at   INTEGER NOT NULL
   );
   CREATE UNIQUE INDEX deck_set_default ON deck_set (is_default) WHERE is_default = 1;
   INSERT INTO deck_set (name, is_default, created_at, updated_at)
     VALUES ('My words', 1, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER),
             CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER));
   CREATE TABLE card_v2 (
     id                INTEGER PRIMARY KEY AUTOINCREMENT,
     text              TEXT NOT NULL,
     kind              TEXT NOT NULL CHECK (kind IN ('word', 'phrase', 'idiom')),
     language          TEXT NOT NULL,
     meaning           TEXT,
     note              TEXT,
     ipa               TEXT,
     examples          TEXT NOT NULL DEFAULT '[]',
     ease              REAL NOT NULL,
     interval          INTEGER NOT NULL,
     repetitions       INTEGER NOT NULL,
     lapses            INTEGER NOT NULL,
     due               INTEGER NOT NULL,
     added_at          INTEGER NOT NULL,
     last_reviewed_at  INTEGER,
     UNIQUE (text, kind, language)
   );
   INSERT INTO card_v2 (text, kind, language, ease, interval, repetitions, lapses, due, added_at, last_reviewed_at)
     SELECT word, 'word', 'en', ease, interval, repetitions, lapses, due, added_at, last_reviewed_at
     FROM card ORDER BY added_at, word;
   DROP TABLE card;
   ALTER TABLE card_v2 RENAME TO card;
   CREATE INDEX card_due ON card (due);
   CREATE TABLE card_set (
     card_id   INTEGER NOT NULL,
     set_id    INTEGER NOT NULL,
     added_at  INTEGER NOT NULL,
     PRIMARY KEY (card_id, set_id)
   );
   CREATE INDEX card_set_set ON card_set (set_id);
   INSERT INTO card_set (card_id, set_id, added_at)
     SELECT c.id, s.id, c.added_at FROM card c, deck_set s WHERE s.is_default = 1;
   ALTER TABLE review_log ADD COLUMN card_id INTEGER;
   UPDATE review_log SET card_id =
     (SELECT id FROM card WHERE text = review_log.word AND kind = 'word' AND language = 'en');
   CREATE INDEX review_log_card ON review_log (card_id);
   ALTER TABLE quiz_log ADD COLUMN card_id INTEGER;
   UPDATE quiz_log SET card_id =
     (SELECT id FROM card WHERE text = quiz_log.word AND kind = 'word' AND language = 'en');
   CREATE INDEX quiz_log_card ON quiz_log (card_id);`,
  // ENGC-275: the pronunciation game per flashcard set, and practice attempts tagged with the set.
  `CREATE TABLE set_game_progress (
     set_id           INTEGER NOT NULL,
     card_id          INTEGER NOT NULL,
     stars            INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 3),
     avg_score        REAL NOT NULL,
     best_score       REAL NOT NULL,
     attempts         INTEGER NOT NULL,
     first_passed_at  INTEGER NOT NULL,
     last_passed_at   INTEGER NOT NULL,
     PRIMARY KEY (set_id, card_id)
   );
   ALTER TABLE attempts ADD COLUMN set_id INTEGER;`,
  // Cards are told apart by kind and language too, so a review is unique per card, not per text.
  `CREATE TABLE review_log_v2 (
     id             INTEGER PRIMARY KEY AUTOINCREMENT,
     word           TEXT NOT NULL,
     card_id        INTEGER,
     reviewed_at    INTEGER NOT NULL,
     grade          INTEGER NOT NULL CHECK (grade BETWEEN 1 AND 5),
     prev_interval  INTEGER NOT NULL,
     is_new         INTEGER NOT NULL,
     UNIQUE (card_id, reviewed_at)
   );
   INSERT INTO review_log_v2 (id, word, card_id, reviewed_at, grade, prev_interval, is_new)
     SELECT id, word, card_id, reviewed_at, grade, prev_interval, is_new FROM review_log;
   DROP TABLE review_log;
   ALTER TABLE review_log_v2 RENAME TO review_log;
   CREATE INDEX review_log_time ON review_log (reviewed_at);
   CREATE INDEX review_log_card ON review_log (card_id);`,
]

export class FutureSchemaError extends Error {
  constructor(found: number, supported: number) {
    super(`Database schema v${found} is newer than this app supports (v${supported})`)
  }
}

export function currentVersion(db: Database.Database): number {
  return db.pragma('user_version', { simple: true }) as number
}

/** Applies pending migrations, each in its own transaction. Returns the resulting version. */
export function migrate(db: Database.Database, migrations: readonly string[] = MIGRATIONS): number {
  const from = currentVersion(db)
  if (from > migrations.length) throw new FutureSchemaError(from, migrations.length)
  for (let v = from; v < migrations.length; v++) {
    db.transaction(() => {
      db.exec(migrations[v]!)
      db.pragma(`user_version = ${v + 1}`)
    })()
  }
  return migrations.length
}
