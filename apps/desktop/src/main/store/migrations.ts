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
  // Sync (ENGC-285). Every synced row has a stable id, and a trigger records each insert,
  // update and delete in `sync_journal` in the same transaction, while `sync_state.journal` is 1. A delete is a
  // journal entry, so no reader sees a tombstone. Settings: only the preferences that follow a person, not those of
  // a device (onboarding, llmSource, checkForUpdates, starPrompt, hotkeys, window places, dictionary packs).
  // Ids: a card is its natural key (kind:language:text) and a review is its card plus the time, so the same card or
  // review on two computers has one id and the engine merges them without a re-key; the default set is 'default'.
  // A natural id already taken (a card renamed to free its old text) falls back to a random one. Rows with no natural
  // identity (other sets, quizzes, messages) get a random id: each belongs to one computer until it syncs.
  `CREATE TABLE sync_state (
     id          INTEGER PRIMARY KEY CHECK (id = 1),
     device_id   TEXT NOT NULL,
     journal     INTEGER NOT NULL DEFAULT 0,
     account_id  TEXT,
     epoch       INTEGER,
     pulled_seq  INTEGER NOT NULL DEFAULT 0,
     merging     INTEGER NOT NULL DEFAULT 0
   );
   INSERT INTO sync_state (id, device_id) VALUES (1, lower(hex(randomblob(16))));
   CREATE TABLE sync_recording (
     attempt_id  TEXT PRIMARY KEY,
     state       TEXT NOT NULL CHECK (state IN ('uploaded', 'remote', 'skipped')),
     tried_at    INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE sync_journal (
     seq  INTEGER PRIMARY KEY AUTOINCREMENT,
     tbl  TEXT NOT NULL,
     key  TEXT NOT NULL,
     op   TEXT NOT NULL CHECK (op IN ('put', 'delete')),
     at   INTEGER NOT NULL
   );
   ALTER TABLE card ADD COLUMN sync_id TEXT;
   ALTER TABLE deck_set ADD COLUMN sync_id TEXT;
   ALTER TABLE review_log ADD COLUMN sync_id TEXT;
   ALTER TABLE quiz_log ADD COLUMN sync_id TEXT;
   ALTER TABLE agent_message ADD COLUMN sync_id TEXT;
   ALTER TABLE card_set ADD COLUMN sync_id TEXT;
   ALTER TABLE set_game_progress ADD COLUMN sync_id TEXT;
   UPDATE card SET sync_id = kind || ':' || language || ':' || text;
   -- A ':' in a language can make two different cards name alike: the later one gets a random id.
   UPDATE card SET sync_id = lower(hex(randomblob(16))) WHERE rowid IN (
     SELECT c.rowid FROM card c WHERE EXISTS (SELECT 1 FROM card d WHERE d.sync_id = c.sync_id AND d.rowid < c.rowid));
   CREATE INDEX card_fold ON card (kind, language, lower(text));
   UPDATE deck_set SET sync_id = CASE WHEN is_default = 1 THEN 'default' ELSE lower(hex(randomblob(16))) END;
   UPDATE review_log SET sync_id = COALESCE((SELECT sync_id FROM card WHERE id = review_log.card_id) || '@' || reviewed_at, lower(hex(randomblob(16))));
   UPDATE quiz_log SET sync_id = lower(hex(randomblob(16)));
   UPDATE agent_message SET sync_id = lower(hex(randomblob(16)));
   UPDATE card_set SET sync_id = COALESCE((SELECT sync_id FROM deck_set WHERE id = card_set.set_id) || ':' || (SELECT sync_id FROM card WHERE id = card_set.card_id), lower(hex(randomblob(16))));
   UPDATE set_game_progress SET sync_id = COALESCE((SELECT sync_id FROM deck_set WHERE id = set_game_progress.set_id) || ':' || (SELECT sync_id FROM card WHERE id = set_game_progress.card_id), lower(hex(randomblob(16))));
   CREATE UNIQUE INDEX card_sync ON card (sync_id);
   CREATE UNIQUE INDEX deck_set_sync ON deck_set (sync_id);
   CREATE UNIQUE INDEX review_log_sync ON review_log (sync_id);
   CREATE UNIQUE INDEX quiz_log_sync ON quiz_log (sync_id);
   CREATE UNIQUE INDEX agent_message_sync ON agent_message (sync_id);
   CREATE UNIQUE INDEX card_set_sync ON card_set (sync_id);
   CREATE UNIQUE INDEX set_game_progress_sync ON set_game_progress (sync_id);
   CREATE TRIGGER card_sync_insert AFTER INSERT ON card BEGIN
     UPDATE card SET sync_id = CASE WHEN EXISTS (SELECT 1 FROM card WHERE sync_id = NEW.kind || ':' || NEW.language || ':' || NEW.text) THEN lower(hex(randomblob(16))) ELSE NEW.kind || ':' || NEW.language || ':' || NEW.text END WHERE rowid = NEW.rowid AND sync_id IS NULL;
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'card', sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM card WHERE rowid = NEW.rowid AND (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER card_sync_update AFTER UPDATE OF text, kind, language, meaning, note, ipa, examples, ease, interval, repetitions, lapses, due, added_at, last_reviewed_at ON card BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'card', NEW.sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER card_sync_delete AFTER DELETE ON card BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'card', OLD.sync_id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND OLD.sync_id IS NOT NULL;
   END;
   CREATE TRIGGER deck_set_sync_insert AFTER INSERT ON deck_set BEGIN
     UPDATE deck_set SET sync_id = CASE WHEN NEW.is_default = 1 AND NOT EXISTS (SELECT 1 FROM deck_set WHERE sync_id = 'default') THEN 'default' ELSE lower(hex(randomblob(16))) END WHERE rowid = NEW.rowid AND sync_id IS NULL;
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'deck_set', sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM deck_set WHERE rowid = NEW.rowid AND (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER deck_set_sync_update AFTER UPDATE OF name, description, source, is_default, created_at, updated_at ON deck_set BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'deck_set', NEW.sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER deck_set_sync_delete AFTER DELETE ON deck_set BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'deck_set', OLD.sync_id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND OLD.sync_id IS NOT NULL;
   END;
   CREATE TRIGGER review_log_sync_insert AFTER INSERT ON review_log BEGIN
     UPDATE review_log SET sync_id = COALESCE((SELECT c.sync_id || '@' || NEW.reviewed_at FROM card c WHERE c.id = NEW.card_id AND NOT EXISTS (SELECT 1 FROM review_log r WHERE r.sync_id = c.sync_id || '@' || NEW.reviewed_at)), lower(hex(randomblob(16)))) WHERE rowid = NEW.rowid AND sync_id IS NULL;
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'review_log', sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM review_log WHERE rowid = NEW.rowid AND (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER review_log_sync_update AFTER UPDATE OF word, card_id, reviewed_at, grade, prev_interval, is_new ON review_log BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'review_log', NEW.sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER review_log_sync_delete AFTER DELETE ON review_log BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'review_log', OLD.sync_id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND OLD.sync_id IS NOT NULL;
   END;
   CREATE TRIGGER quiz_log_sync_insert AFTER INSERT ON quiz_log BEGIN
     UPDATE quiz_log SET sync_id = lower(hex(randomblob(16))) WHERE rowid = NEW.rowid AND sync_id IS NULL;
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'quiz_log', sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM quiz_log WHERE rowid = NEW.rowid AND (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER quiz_log_sync_update AFTER UPDATE OF word, card_id, answered_at, correct ON quiz_log BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'quiz_log', NEW.sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER quiz_log_sync_delete AFTER DELETE ON quiz_log BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'quiz_log', OLD.sync_id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND OLD.sync_id IS NOT NULL;
   END;
   CREATE TRIGGER agent_message_sync_insert AFTER INSERT ON agent_message BEGIN
     UPDATE agent_message SET sync_id = lower(hex(randomblob(16))) WHERE rowid = NEW.rowid AND sync_id IS NULL;
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'agent_message', sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM agent_message WHERE rowid = NEW.rowid AND (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER agent_message_sync_update AFTER UPDATE OF conversation_id, role, text, created_at, cards, speech ON agent_message BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'agent_message', NEW.sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER agent_message_sync_delete AFTER DELETE ON agent_message BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'agent_message', OLD.sync_id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND OLD.sync_id IS NOT NULL;
   END;
   CREATE TRIGGER card_set_sync_insert AFTER INSERT ON card_set BEGIN
     UPDATE card_set SET sync_id = COALESCE((SELECT sync_id FROM deck_set WHERE id = NEW.set_id) || ':' || (SELECT sync_id FROM card WHERE id = NEW.card_id), lower(hex(randomblob(16)))) WHERE rowid = NEW.rowid AND sync_id IS NULL;
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'card_set', sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM card_set WHERE rowid = NEW.rowid AND (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER card_set_sync_update AFTER UPDATE OF added_at ON card_set BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'card_set', NEW.sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER card_set_sync_delete AFTER DELETE ON card_set BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'card_set', OLD.sync_id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND OLD.sync_id IS NOT NULL;
   END;
   CREATE TRIGGER set_game_progress_sync_insert AFTER INSERT ON set_game_progress BEGIN
     UPDATE set_game_progress SET sync_id = COALESCE((SELECT sync_id FROM deck_set WHERE id = NEW.set_id) || ':' || (SELECT sync_id FROM card WHERE id = NEW.card_id), lower(hex(randomblob(16)))) WHERE rowid = NEW.rowid AND sync_id IS NULL;
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'set_game_progress', sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) FROM set_game_progress WHERE rowid = NEW.rowid AND (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER set_game_progress_sync_update AFTER UPDATE OF stars, avg_score, best_score, attempts, first_passed_at, last_passed_at ON set_game_progress BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'set_game_progress', NEW.sync_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER set_game_progress_sync_delete AFTER DELETE ON set_game_progress BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'set_game_progress', OLD.sync_id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND OLD.sync_id IS NOT NULL;
   END;
   CREATE TRIGGER attempts_sync_insert AFTER INSERT ON attempts BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'attempts', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER attempts_sync_update AFTER UPDATE ON attempts BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'attempts', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER attempts_sync_delete AFTER DELETE ON attempts BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'attempts', OLD.id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER translation_sync_insert AFTER INSERT ON translation BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'translation', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER translation_sync_update AFTER UPDATE ON translation BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'translation', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER translation_sync_delete AFTER DELETE ON translation BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'translation', OLD.id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER agent_conversation_sync_insert AFTER INSERT ON agent_conversation BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'agent_conversation', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER agent_conversation_sync_update AFTER UPDATE ON agent_conversation BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'agent_conversation', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER agent_conversation_sync_delete AFTER DELETE ON agent_conversation BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'agent_conversation', OLD.id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER game_progress_sync_insert AFTER INSERT ON game_progress BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'game_progress', CAST(NEW.chapter_order AS TEXT), 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER game_progress_sync_update AFTER UPDATE ON game_progress BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'game_progress', CAST(NEW.chapter_order AS TEXT), 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER game_progress_sync_delete AFTER DELETE ON game_progress BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'game_progress', CAST(OLD.chapter_order AS TEXT), 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER sound_progress_sync_insert AFTER INSERT ON sound_progress BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'sound_progress', NEW.sound_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER sound_progress_sync_update AFTER UPDATE ON sound_progress BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'sound_progress', NEW.sound_id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER sound_progress_sync_delete AFTER DELETE ON sound_progress BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'sound_progress', OLD.sound_id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER settings_sync_insert AFTER INSERT ON settings BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'settings', NEW.key, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND NEW.key IN ('learningLanguage', 'pronunciationGuideLanguage', 'practiceVoice', 'silenceAutoStop', 'theme', 'newCardsPerDay', 'reviewsPerDay', 'gamePassReviews', 'wordImages', 'captionsVisible', 'pronunciationFeedback', 'grammarFeedback', 'saveTranslations');
   END;
   CREATE TRIGGER settings_sync_update AFTER UPDATE ON settings BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'settings', NEW.key, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND NEW.key IN ('learningLanguage', 'pronunciationGuideLanguage', 'practiceVoice', 'silenceAutoStop', 'theme', 'newCardsPerDay', 'reviewsPerDay', 'gamePassReviews', 'wordImages', 'captionsVisible', 'pronunciationFeedback', 'grammarFeedback', 'saveTranslations');
   END;
   CREATE TRIGGER settings_sync_delete AFTER DELETE ON settings BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'settings', OLD.key, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1 AND OLD.key IN ('learningLanguage', 'pronunciationGuideLanguage', 'practiceVoice', 'silenceAutoStop', 'theme', 'newCardsPerDay', 'reviewsPerDay', 'gamePassReviews', 'wordImages', 'captionsVisible', 'pronunciationFeedback', 'grammarFeedback', 'saveTranslations');
   END;`,
  // Writing coach (ENGC-323): pieces of writing with their draft, and every checked attempt.
  `CREATE TABLE writing (
     id          TEXT PRIMARY KEY,
     type        TEXT NOT NULL,
     question    TEXT NOT NULL,
     figure      TEXT NOT NULL,
     draft       TEXT NOT NULL,
     created_at  INTEGER NOT NULL,
     updated_at  INTEGER NOT NULL
   );
   CREATE TABLE writing_attempt (
     id          TEXT PRIMARY KEY,
     writing_id  TEXT NOT NULL,
     created_at  INTEGER NOT NULL,
     text        TEXT NOT NULL,
     feedback    TEXT NOT NULL,
     rewrite     TEXT
   );
   CREATE INDEX writing_attempt_piece ON writing_attempt (writing_id);
   CREATE TRIGGER writing_sync_insert AFTER INSERT ON writing BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'writing', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER writing_sync_update AFTER UPDATE ON writing BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'writing', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER writing_sync_delete AFTER DELETE ON writing BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'writing', OLD.id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER writing_attempt_sync_insert AFTER INSERT ON writing_attempt BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'writing_attempt', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER writing_attempt_sync_update AFTER UPDATE ON writing_attempt BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'writing_attempt', NEW.id, 'put', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;
   CREATE TRIGGER writing_attempt_sync_delete AFTER DELETE ON writing_attempt BEGIN
     INSERT INTO sync_journal (tbl, key, op, at) SELECT 'writing_attempt', OLD.id, 'delete', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) WHERE (SELECT journal FROM sync_state WHERE id = 1) = 1;
   END;`,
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
