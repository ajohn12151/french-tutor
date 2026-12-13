import { db } from "./db";
import type { SkillScores } from "./languages/types";
import { SKILL_NAMES } from "./languages/types";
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

export function getProfile(): Profile {
  const row = db()
    .prepare("SELECT lang, cefr_level, skill_scores, goals, placed_at, demo_unlocked FROM learner_profile WHERE id = 1")
    .get() as Record<string, unknown> | undefined;

  if (!row) {
    // migrate() guarantees the row, so this only fires if someone deleted it.
    db().exec("INSERT OR IGNORE INTO learner_profile (id) VALUES (1)");
    return { lang: "fr", cefr_level: "A0", skill_scores: DEFAULT_SKILLS, goals: "", placed_at: null, demo_unlocked: false };
  }

  return {
    lang: String(row.lang),
    cefr_level: String(row.cefr_level),
    skill_scores: parseSkills(row.skill_scores),
    goals: String(row.goals ?? ""),
    placed_at: row.placed_at ? String(row.placed_at) : null,
    demo_unlocked: Boolean(row.demo_unlocked),
  };
}

export function updateProfile(patch: Partial<Omit<Profile, "skill_scores" | "demo_unlocked">> & { skill_scores?: Partial<SkillScores> }): void {
  const current = getProfile();
  const merged: Profile = {
    lang: patch.lang ?? current.lang,
    cefr_level: patch.cefr_level ?? current.cefr_level,
    goals: patch.goals ?? current.goals,
    placed_at: patch.placed_at !== undefined ? patch.placed_at : current.placed_at,
    skill_scores: { ...current.skill_scores, ...(patch.skill_scores ?? {}) },
    demo_unlocked: current.demo_unlocked,
  };

  db()
    .prepare(
      `UPDATE learner_profile
         SET lang = ?, cefr_level = ?, skill_scores = ?, goals = ?, placed_at = ?,
             updated_at = datetime('now')
       WHERE id = 1`,
    )
    .run(
      merged.lang,
      merged.cefr_level,
      JSON.stringify(merged.skill_scores),
      merged.goals,
      merged.placed_at,
    );
}

/** Let a visitor try Talk without meeting the comprehension gate. */
export function unlockDemo(): void {
  db().prepare("UPDATE learner_profile SET demo_unlocked = 1 WHERE id = 1").run();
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
