import { db } from "./db";

/**
 * XP and streaks, derived from what is already stored (sessions, reviews,
 * immersion logs), so there is no extra state to keep in sync.
 *
 *   speaking      10 XP a minute you actually spoke, at least 5 per session
 *   sound pairs   5 XP a round + 2 per pair you heard right
 *   review        2 XP a card
 *   immersion     1 XP per 2 minutes logged
 */
export const DAILY_GOAL_XP = 30;

export interface XpEvent {
  at: string; // SQLite UTC "YYYY-MM-DD HH:MM:SS"
  xp: number;
}

export function xpEvents(lang: string): XpEvent[] {
  const d = db();
  const sessions = d
    .prepare(
      `SELECT ended_at AS at, mode, speaking_s, summary FROM sessions
        WHERE lang = ? AND ended_at IS NOT NULL`,
    )
    .all(lang) as { at: string; mode: string; speaking_s: number; summary: string | null }[];
  const reviews = d
    .prepare(
      `SELECT r.reviewed_at AS at FROM reviews r JOIN cards c ON c.id = r.card_id WHERE c.lang = ?`,
    )
    .all(lang) as { at: string }[];
  const immersion = d
    .prepare(`SELECT logged_at AS at, minutes FROM immersion_logs WHERE lang = ?`)
    .all(lang) as { at: string; minutes: number }[];

  return [
    ...sessions.map((s) => ({ at: s.at, xp: sessionXp(s.mode, s.speaking_s, s.summary) })),
    ...reviews.map((r) => ({ at: r.at, xp: 2 })),
    ...immersion.map((i) => ({ at: i.at, xp: Math.round(i.minutes / 2) })),
  ];
}

export function sessionXp(mode: string, speakingS: number, summary: string | null): number {
  if (mode === "pairs" || mode === "core") {
    const correct = Number((safeJson(summary) as { correct?: number }).correct ?? 0);
    return 5 + 2 * correct;
  }
  return Math.max(5, Math.round((speakingS / 60) * 10));
}

/** Local calendar day ("YYYY-MM-DD") for a SQLite UTC timestamp or a Date. */
export function localDay(at: string | Date): string {
  const d = typeof at === "string" ? new Date(at.replace(" ", "T") + "Z") : at;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Days in a row with any XP, counting back from today. Nothing yet today
 * doesn't break the streak until the day is over, so it counts from yesterday.
 */
export function streak(activeDays: Set<string>, today: Date = new Date()): number {
  const day = new Date(today);
  if (!activeDays.has(localDay(day))) day.setDate(day.getDate() - 1);
  let n = 0;
  while (activeDays.has(localDay(day))) {
    n++;
    day.setDate(day.getDate() - 1);
  }
  return n;
}

export interface XpSummary {
  today: number;
  total: number;
  streak: number;
  goal: number;
  /** The last 7 local days, oldest first, with whether each had XP. */
  week: { day: string; label: string; active: boolean }[];
}

export function xpSummary(lang: string, now: Date = new Date()): XpSummary {
  const todayKey = localDay(now);
  const days = new Set<string>();
  let today = 0;
  let total = 0;
  for (const e of xpEvents(lang)) {
    if (e.xp <= 0) continue;
    const k = localDay(e.at);
    days.add(k);
    total += e.xp;
    if (k === todayKey) today += e.xp;
  }
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    return { day: localDay(d), label: "SMTWTFS"[d.getDay()], active: days.has(localDay(d)) };
  });
  return { today, total, streak: streak(days, now), goal: DAILY_GOAL_XP, week };
}

/** Record a finished lesson round (sound pairs, core words) so it earns XP and counts toward the streak. */
export function logRound(lang: string, mode: "pairs" | "core", correct: number, total: number, durationS: number): void {
  db()
    .prepare(
      `INSERT INTO sessions (lang, mode, ended_at, duration_s, summary)
       VALUES (?, ?, datetime('now'), ?, ?)`,
    )
    .run(lang, mode, Math.round(durationS), JSON.stringify({ correct, total }));
}

function safeJson(s: string | null): unknown {
  try {
    return s ? JSON.parse(s) : {};
  } catch {
    return {};
  }
}
