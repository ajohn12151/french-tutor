import { DatabaseSync } from "node:sqlite";
import path from "node:path";

/**
 * Single-user local storage. One SQLite file at the project root.
 *
 * Uses Node's built-in `node:sqlite` rather than better-sqlite3 so there's no
 * native compile step on Windows. It's flagged experimental by Node, which for
 * a personal app on a pinned Node version is an acceptable trade — the API is
 * a close match for better-sqlite3 if it ever needs swapping.
 */

const DB_PATH = process.env.TUTOR_DB_PATH ?? path.join(process.cwd(), "tutor.db");

let _db: DatabaseSync | null = null;

export function db(): DatabaseSync {
  if (_db) return _db;
  _db = new DatabaseSync(DB_PATH);
  _db.exec("PRAGMA journal_mode = WAL");
  _db.exec("PRAGMA foreign_keys = ON");
  migrate(_db);
  return _db;
}

const SCHEMA = `
-- Exactly one row. Who you currently are as a learner.
CREATE TABLE IF NOT EXISTS learner_profile (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  lang          TEXT    NOT NULL DEFAULT 'fr',
  cefr_level    TEXT    NOT NULL DEFAULT 'A0',
  skill_scores  TEXT    NOT NULL DEFAULT '{}',   -- JSON: { listening, speaking, grammar, vocab, pronunciation } 0-100
  goals         TEXT    NOT NULL DEFAULT '',
  placed_at     TEXT,                            -- ISO; null until placement runs
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- One row per practice session of any mode.
CREATE TABLE IF NOT EXISTS sessions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  lang         TEXT    NOT NULL DEFAULT 'fr',
  mode         TEXT    NOT NULL,                 -- conversation | review | shadow | decode | placement
  scenario_id  INTEGER REFERENCES scenarios(id),
  started_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  ended_at     TEXT,
  duration_s   INTEGER NOT NULL DEFAULT 0,
  speaking_s   INTEGER NOT NULL DEFAULT 0,       -- time YOU spent talking; the metric that matters
  transcript   TEXT    NOT NULL DEFAULT '[]',    -- JSON: [{ role, text, at }]
  summary      TEXT,
  analyzed_at  TEXT,                             -- set once repair analysis has run
  input_tokens          INTEGER NOT NULL DEFAULT 0,
  output_tokens         INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens     INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens    INTEGER NOT NULL DEFAULT 0
);

-- Everything scheduled by FSRS: vocabulary, multi-word chunks, grammar points, sounds.
CREATE TABLE IF NOT EXISTS cards (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  lang              TEXT    NOT NULL DEFAULT 'fr',
  type              TEXT    NOT NULL,            -- vocab | chunk | grammar | phoneme
  front             TEXT    NOT NULL,            -- the English/situation prompt
  back              TEXT    NOT NULL,            -- the target French
  hint              TEXT,                        -- optional disambiguator
  trouble_spot      TEXT,                        -- FK-ish into the language pack's troubleSpots
  source_session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
  fsrs_state        TEXT    NOT NULL,            -- JSON: the whole ts-fsrs Card object
  due               TEXT    NOT NULL,            -- ISO, denormalized from fsrs_state for indexing
  suspended         INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (lang, type, back, front)
);

CREATE INDEX IF NOT EXISTS idx_cards_due ON cards(lang, suspended, due);

-- One row per graded recall attempt.
CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id     INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  session_id  INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
  rating      INTEGER NOT NULL,                  -- ts-fsrs Rating: 1 Again .. 4 Easy
  transcript  TEXT,                              -- what you actually said
  elapsed_ms  INTEGER NOT NULL DEFAULT 0,
  reviewed_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_reviews_card ON reviews(card_id, reviewed_at);

-- Mined from conversation transcripts by the repair pass.
CREATE TABLE IF NOT EXISTS errors (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id   INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  kind         TEXT    NOT NULL,                 -- gender | conjugation | word_order | vocab_gap
                                                 -- | pronunciation | avoidance | register
  learner_said TEXT,
  target       TEXT    NOT NULL,
  explanation  TEXT    NOT NULL,
  trouble_spot TEXT,
  card_id      INTEGER REFERENCES cards(id) ON DELETE SET NULL,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_errors_kind ON errors(kind, created_at);

-- Task-based practice situations. Seeded from the language pack, extendable.
CREATE TABLE IF NOT EXISTS scenarios (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  lang                 TEXT    NOT NULL DEFAULT 'fr',
  cefr                 TEXT    NOT NULL,         -- A1 | A2 | B1 | B2
  title                TEXT    NOT NULL,
  goal                 TEXT    NOT NULL,         -- what YOU must accomplish
  completion_condition TEXT    NOT NULL,         -- how we know the task succeeded
  seed_prompt          TEXT    NOT NULL,         -- who Claude plays, and how
  target_skills        TEXT    NOT NULL DEFAULT '[]',
  times_run            INTEGER NOT NULL DEFAULT 0,
  last_run_at          TEXT,
  UNIQUE (lang, title)
);

CREATE INDEX IF NOT EXISTS idx_scenarios_pick ON scenarios(lang, cefr, times_run);

-- Self-reported external immersion (shows/podcasts watched outside the app).
-- This is the "understood hours" input-side metric; speaking_s on sessions is
-- the output-side one. The two are tracked separately on purpose.
CREATE TABLE IF NOT EXISTS immersion_logs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  lang          TEXT    NOT NULL DEFAULT 'fr',
  minutes       INTEGER NOT NULL,
  comprehension TEXT    NOT NULL,              -- too_easy | just_right | too_hard
  logged_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_immersion_lang ON immersion_logs(lang, logged_at);
`;

function migrate(d: DatabaseSync): void {
  d.exec(SCHEMA);
  // Guarantee the singleton profile row exists so callers never handle "no profile yet".
  d.exec("INSERT OR IGNORE INTO learner_profile (id) VALUES (1)");
  // cards predates the frequency-core deck; added via ALTER rather than a
  // schema rewrite so existing rows default to 'conversation' (mistake-sourced).
  try {
    d.exec("ALTER TABLE cards ADD COLUMN origin TEXT NOT NULL DEFAULT 'conversation'");
  } catch {
    /* column already exists */
  }
}

/** Force schema creation without going through a request. Used by scripts/db-init.mjs. */
export function initDb(): string {
  db();
  return DB_PATH;
}
