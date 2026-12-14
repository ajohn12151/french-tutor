import initSqlJs, { type Database, type SqlValue } from "sql.js";

/**
 * Per-browser storage: the same SQLite schema, run in the browser via sql.js
 * (SQLite compiled to WASM) and saved to IndexedDB after every write.
 *
 * Each visitor's learning data stays on their own device; there is no server
 * database. `db()` is synchronous like the old node:sqlite handle, so callers
 * didn't change. `initDb()` must have resolved first (the Boot component and
 * the test scripts await it).
 */

type Params = (SqlValue | undefined)[];

export interface Stmt {
  get(...params: Params): Record<string, unknown> | undefined;
  all(...params: Params): Record<string, unknown>[];
  run(...params: Params): { lastInsertRowid: number; changes: number };
}

export interface Db {
  prepare(sql: string): Stmt;
  exec(sql: string): void;
}

let _raw: Database | null = null;
let _db: Db | null = null;
let _sql: Awaited<ReturnType<typeof initSqlJs>> | null = null;

const isBrowser = typeof window !== "undefined";
const IDB_NAME = "french-tutor";
const IDB_STORE = "kv";
const IDB_KEY = "tutor.db";

export function db(): Db {
  if (!_db) throw new Error("Database not ready: initDb() has not finished.");
  return _db;
}

/** Load sql.js and the saved database (or a fresh one). Safe to call repeatedly. */
export async function initDb(): Promise<void> {
  if (_db) return;
  _sql ??= await initSqlJs(isBrowser ? { locateFile: () => "/sql-wasm.wasm" } : undefined);
  const saved = isBrowser ? await idbGet() : null;
  open(new _sql.Database(saved ?? undefined));
}

/** Replace the current database with an uploaded tutor.db file. */
export async function importDb(bytes: Uint8Array): Promise<void> {
  await initDb();
  const next = new _sql!.Database(bytes);
  try {
    // Fail before touching the current data if the file isn't a tutor database.
    next.exec("SELECT 1 FROM learner_profile LIMIT 1");
  } catch (err) {
    next.close();
    throw err;
  }
  const prev = _raw;
  open(next);
  prev?.close();
  await persistNow();
}

export function exportDb(): Uint8Array {
  if (!_raw) throw new Error("Database not ready.");
  const bytes = _raw.export();
  _raw.exec("PRAGMA foreign_keys = ON"); // export() resets connection pragmas
  return bytes;
}

/** Whether this device has any learning activity yet (sessions, cards or immersion). */
export function hasProgress(): boolean {
  const n = db()
    .prepare("SELECT (SELECT COUNT(*) FROM sessions) + (SELECT COUNT(*) FROM cards) + (SELECT COUNT(*) FROM immersion_logs) AS n")
    .get()?.n;
  return Number(n ?? 0) > 0;
}

/** Wipe everything (Settings -> reset). */
export async function resetDb(): Promise<void> {
  await initDb();
  _raw?.close();
  open(new _sql!.Database());
  await persistNow();
}

function open(raw: Database): void {
  _raw = raw;
  const clean = (p: Params) => p.map((v) => (v === undefined ? null : v));
  const lastId = () => Number(raw.exec("SELECT last_insert_rowid()")[0]?.values[0]?.[0] ?? 0);
  _db = {
    prepare(sql) {
      const rows = (params: Params, first: boolean) => {
        const st = raw.prepare(sql);
        try {
          st.bind(clean(params));
          const out: Record<string, unknown>[] = [];
          while (st.step()) {
            out.push(st.getAsObject());
            if (first) break;
          }
          return out;
        } finally {
          st.free();
        }
      };
      return {
        get: (...p) => rows(p, true)[0],
        all: (...p) => rows(p, false),
        run: (...p) => {
          raw.run(sql, clean(p));
          const changes = raw.getRowsModified();
          schedulePersist();
          return { lastInsertRowid: lastId(), changes };
        },
      };
    },
    exec(sql) {
      raw.exec(sql);
      schedulePersist();
    },
  };
  raw.exec("PRAGMA foreign_keys = ON");
  migrate(_db);
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Set when another tab saved after we loaded: saving now would overwrite its work. */
let stale = false;
const channel = isBrowser && "BroadcastChannel" in window ? new BroadcastChannel(IDB_NAME) : null;

/** Boot listens for this and shows a banner; saving must never fail silently. */
function reportProblem(message: string): void {
  window.dispatchEvent(new CustomEvent("tutor-db-problem", { detail: message }));
}

function schedulePersist(): void {
  if (!isBrowser) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void persistNow(), 300);
}

async function persistNow(): Promise<void> {
  if (!isBrowser || !_raw) return;
  if (timer) clearTimeout(timer);
  timer = null;
  if (stale) {
    reportProblem("Your progress changed in another tab. Reload this page before continuing, or this tab's changes won't be saved.");
    return;
  }
  try {
    await idbPut(exportDb());
    channel?.postMessage("saved");
    window.dispatchEvent(new Event("tutor-db-saved")); // lib/sync.ts uploads from this
  } catch (err) {
    reportProblem(`Couldn't save progress in this browser (${err instanceof Error ? err.message : String(err)}). Export a backup in Settings.`);
  }
}

if (isBrowser) {
  // Don't lose the last 300ms of writes when the tab closes.
  window.addEventListener("pagehide", () => void persistNow());
  channel?.addEventListener("message", () => {
    stale = true;
  });
  // Ask the browser not to evict our IndexedDB under storage pressure.
  void navigator.storage?.persist?.().catch(() => {});
}

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(): Promise<Uint8Array | null> {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const req = d.transaction(IDB_STORE).objectStore(IDB_STORE).get(IDB_KEY);
    req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(bytes: Uint8Array): Promise<void> {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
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

-- Level and skills per language (learner_profile.lang says which is active).
CREATE TABLE IF NOT EXISTS language_profiles (
  lang          TEXT    PRIMARY KEY,
  cefr_level    TEXT    NOT NULL DEFAULT 'A0',
  skill_scores  TEXT    NOT NULL DEFAULT '{}',
  goals         TEXT    NOT NULL DEFAULT '',
  placed_at     TEXT,
  demo_unlocked INTEGER NOT NULL DEFAULT 0,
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

function migrate(d: Db): void {
  d.exec(SCHEMA);
  // Guarantee the singleton profile row exists so callers never handle "no profile yet".
  d.exec("INSERT OR IGNORE INTO learner_profile (id) VALUES (1)");
  // Columns added after the first schema; ALTER so older tutor.db files upgrade in place.
  for (const alter of [
    "ALTER TABLE cards ADD COLUMN origin TEXT NOT NULL DEFAULT 'conversation'",
    "ALTER TABLE learner_profile ADD COLUMN demo_unlocked INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE reviews ADD COLUMN prev_state TEXT", // card's FSRS state before this review, for undo
  ]) {
    try {
      d.exec(alter);
    } catch {
      /* column already exists */
    }
  }
  // Older databases kept level/skills on learner_profile itself: carry them over once.
  d.exec(`INSERT OR IGNORE INTO language_profiles (lang, cefr_level, skill_scores, goals, placed_at, demo_unlocked)
          SELECT lang, cefr_level, skill_scores, goals, placed_at, demo_unlocked FROM learner_profile WHERE id = 1`);
}
