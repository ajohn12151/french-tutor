import { db } from "./db";
import type { SkillScores } from "./languages/types";
import { SKILL_NAMES } from "./languages/types";
import { DEFAULT_LANG, getPack, type LanguagePack } from "./languages";
import type { Usage } from "./anthropic";

/** Typed access to the SQLite rows, so route handlers never write SQL. */

export interface Profile {
  lang: string;
  cefr_level: string;
  skill_scores: SkillScores;
  goals: string;
  placed_at: string | null;
  /** Set by the "Unlock Talk for a demo" link; bypasses the comprehension gate. */
  demo_unlocked: boolean;
}

export interface TurnRecord {
  role: "learner" | "tutor";
  text: string;
  at: string;
}

const DEFAULT_SKILLS: SkillScores = {
  listening: 0,
  speaking: 0,
  grammar: 0,
  vocab: 0,
  pronunciation: 0,
};

/**
 * The learner's profile for the ACTIVE language. learner_profile (one row)
 * holds which language is active; language_profiles holds level and skills per
 * language, so switching to Spanish doesn't inherit your French level.
 */
export function getProfile(): Profile {
  const lang = activeLang();
  db().prepare("INSERT OR IGNORE INTO language_profiles (lang) VALUES (?)").run(lang);
  const row = db()
    .prepare("SELECT cefr_level, skill_scores, goals, placed_at, demo_unlocked FROM language_profiles WHERE lang = ?")
    .get(lang)!;

  return {
    lang,
    cefr_level: String(row.cefr_level),
    skill_scores: parseSkills(row.skill_scores),
    goals: String(row.goals ?? ""),
    placed_at: row.placed_at ? String(row.placed_at) : null,
    demo_unlocked: Boolean(row.demo_unlocked),
  };
}

function activeLang(): string {
  const row = db().prepare("SELECT lang FROM learner_profile WHERE id = 1").get();
  return row ? String(row.lang) : DEFAULT_LANG;
}

/** Switch the active language. Its own profile row is created on first use. */
export function setActiveLanguage(code: string): void {
  getPack(code); // throws on an unknown code
  db().prepare("UPDATE learner_profile SET lang = ?, updated_at = datetime('now') WHERE id = 1").run(code);
}

/** The language pack for the active language. */
export function activePack(): LanguagePack {
  return getPack(activeLang());
}

export function updateProfile(patch: Partial<Omit<Profile, "skill_scores" | "demo_unlocked" | "lang">> & { skill_scores?: Partial<SkillScores> }): void {
  const current = getProfile();
  db()
    .prepare(
      `UPDATE language_profiles
         SET cefr_level = ?, skill_scores = ?, goals = ?, placed_at = ?, updated_at = datetime('now')
       WHERE lang = ?`,
    )
    .run(
      patch.cefr_level ?? current.cefr_level,
      JSON.stringify({ ...current.skill_scores, ...(patch.skill_scores ?? {}) }),
      patch.goals ?? current.goals,
      patch.placed_at !== undefined ? patch.placed_at : current.placed_at,
      current.lang,
    );
}

/** Let a visitor try Talk without meeting the comprehension gate. */
export function unlockDemo(): void {
  const { lang } = getProfile();
  db().prepare("UPDATE language_profiles SET demo_unlocked = 1 WHERE lang = ?").run(lang);
}

function parseSkills(raw: unknown): SkillScores {
  try {
    const parsed = JSON.parse(String(raw ?? "{}")) as Record<string, unknown>;
    const out = { ...DEFAULT_SKILLS };
    for (const name of SKILL_NAMES) {
      const v = parsed[name];
      if (typeof v === "number" && Number.isFinite(v)) out[name] = Math.max(0, Math.min(100, v));
    }
    return out;
  } catch {
    return { ...DEFAULT_SKILLS };
  }
}

export function createSession(opts: {
  lang: string;
  mode: string;
  scenarioId?: number | null;
}): number {
  const res = db()
    .prepare("INSERT INTO sessions (lang, mode, scenario_id) VALUES (?, ?, ?)")
    .run(opts.lang, opts.mode, opts.scenarioId ?? null);
  return Number(res.lastInsertRowid);
}

export function appendTurn(sessionId: number, turn: TurnRecord): void {
  const row = db().prepare("SELECT transcript FROM sessions WHERE id = ?").get(sessionId) as
    | { transcript: string }
    | undefined;
  if (!row) return;

  let turns: TurnRecord[];
  try {
    turns = JSON.parse(row.transcript) as TurnRecord[];
  } catch {
    turns = [];
  }
  turns.push(turn);
  db().prepare("UPDATE sessions SET transcript = ? WHERE id = ?").run(JSON.stringify(turns), sessionId);
}

export function getTranscript(sessionId: number): TurnRecord[] {
  const row = db().prepare("SELECT transcript FROM sessions WHERE id = ?").get(sessionId) as
    | { transcript: string }
    | undefined;
  if (!row) return [];
  try {
    return JSON.parse(row.transcript) as TurnRecord[];
  } catch {
    return [];
  }
}

/** Accumulate token usage onto a session for the cost readout. */
export function recordUsage(sessionId: number, u: Usage): void {
  db()
    .prepare(
      `UPDATE sessions
          SET input_tokens       = input_tokens       + ?,
              output_tokens      = output_tokens      + ?,
              cache_read_tokens  = cache_read_tokens  + ?,
              cache_write_tokens = cache_write_tokens + ?
        WHERE id = ?`,
    )
    .run(
      u.input_tokens ?? 0,
      u.output_tokens ?? 0,
      u.cache_read_input_tokens ?? 0,
      u.cache_creation_input_tokens ?? 0,
      sessionId,
    );
}

export function endSession(sessionId: number, opts: { durationS: number; speakingS: number }): void {
  db()
    .prepare(
      `UPDATE sessions
          SET ended_at = datetime('now'), duration_s = ?, speaking_s = ?
        WHERE id = ?`,
    )
    .run(Math.round(opts.durationS), Math.round(opts.speakingS), sessionId);
}

export type Comprehension = "too_easy" | "just_right" | "too_hard";

export interface ImmersionLog {
  id: number;
  minutes: number;
  comprehension: Comprehension;
  loggedAt: string;
}

/** Record a self-reported chunk of external immersion (a show, a podcast). */
export function logImmersion(lang: string, minutes: number, comprehension: Comprehension): void {
  db()
    .prepare("INSERT INTO immersion_logs (lang, minutes, comprehension) VALUES (?, ?, ?)")
    .run(lang, Math.round(minutes), comprehension);
}

export function totalImmersionMinutes(lang: string): number {
  const row = db()
    .prepare("SELECT COALESCE(SUM(minutes), 0) AS n FROM immersion_logs WHERE lang = ?")
    .get(lang) as { n: number };
  return row.n;
}

export function recentImmersionLogs(lang: string, limit = 10): ImmersionLog[] {
  return db()
    .prepare(
      `SELECT id, minutes, comprehension, logged_at AS loggedAt
         FROM immersion_logs WHERE lang = ? ORDER BY logged_at DESC LIMIT ?`,
    )
    .all(lang, limit) as unknown as ImmersionLog[];
}

/**
 * The recurring mistakes worth steering the conversation toward. Ordered by how
 * often they've come up recently, not by severity.
 */
export function recentWeakSpots(lang: string, limit = 5): string[] {
  const rows = db()
    .prepare(
      `SELECT e.kind, e.target, COUNT(*) AS n
         FROM errors e
         JOIN sessions s ON s.id = e.session_id
        WHERE s.lang = ?
          AND e.created_at > datetime('now', '-14 days')
        GROUP BY e.kind
        ORDER BY n DESC
        LIMIT ?`,
    )
    .all(lang, limit) as { kind: string; target: string; n: number }[];

  return rows.map((r) => `${r.kind.replace(/_/g, " ")} (${r.n}x, e.g. "${r.target}")`);
}
