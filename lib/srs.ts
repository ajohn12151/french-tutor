import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card as FsrsCard,
  type Grade,
} from "ts-fsrs";
import { db } from "./db";

/**
 * Spaced repetition, FSRS-6 via ts-fsrs.
 *
 * The whole ts-fsrs Card is stored as JSON in `cards.fsrs_state`; `cards.due` is
 * denormalized alongside it purely so the due query can use an index. The
 * library owns the Card shape and will evolve it, so we never shred it into
 * columns.
 */

const scheduler = fsrs(
  generatorParameters({
    // 0.9 is the FSRS default and the retention level its benchmarks target.
    request_retention: 0.9,
    enable_fuzz: true, // spreads reviews out so days don't clump
  }),
);

export { Rating };
export type { Grade };

export type CardType = "vocab" | "chunk" | "grammar" | "phoneme";

export interface StudyCard {
  id: number;
  type: CardType;
  front: string;
  back: string;
  hint: string | null;
  troubleSpot: string | null;
  due: string;
}

export interface NewCard {
  lang: string;
  type: CardType;
  front: string;
  back: string;
  hint?: string | null;
  troubleSpot?: string | null;
  sourceSessionId?: number | null;
  /** 'conversation' (default, mistake-sourced) or 'core' (frequency deck). */
  origin?: "conversation" | "core";
}

/**
 * Insert a card if it isn't already there. Returns the id either way.
 *
 * Deduping matters more than it looks: the same gender mistake will surface in
 * five consecutive sessions, and without this you'd end up reviewing five
 * identical cards.
 */
export function addCard(card: NewCard): number {
  const existing = db()
    .prepare("SELECT id FROM cards WHERE lang = ? AND type = ? AND back = ? AND front = ?")
    .get(card.lang, card.type, card.back, card.front) as { id: number } | undefined;
  if (existing) return existing.id;

  const empty = createEmptyCard(new Date());
  const res = db()
    .prepare(
      `INSERT INTO cards (lang, type, front, back, hint, trouble_spot, source_session_id, fsrs_state, due, origin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      card.lang,
      card.type,
      card.front,
      card.back,
      card.hint ?? null,
      card.troubleSpot ?? null,
      card.sourceSessionId ?? null,
      JSON.stringify(empty),
      toSqlite(empty.due),
      card.origin ?? "conversation",
    );
  return Number(res.lastInsertRowid);
}

/** Cards due now, hardest-overdue first. */
export function dueCards(lang: string, limit = 20): StudyCard[] {
  return db()
    .prepare(
      `SELECT id, type, front, back, hint, trouble_spot AS troubleSpot, due
         FROM cards
        WHERE lang = ? AND suspended = 0 AND due <= datetime('now')
        ORDER BY due ASC
        LIMIT ?`,
    )
    .all(lang, limit) as unknown as StudyCard[];
}

export function dueCount(lang: string): number {
  const row = db()
    .prepare(
      "SELECT COUNT(*) AS n FROM cards WHERE lang = ? AND suspended = 0 AND due <= datetime('now')",
    )
    .get(lang) as { n: number };
  return row.n;
}

/**
 * How many of the frequency-core deck have survived at least one real review
 * (FSRS State.Review), out of how many exist. Used to gate speaking practice —
 * "mastered" here deliberately means "introduced and retained," not "perfect."
 */
export function coreMastery(lang: string): { mastered: number; total: number } {
  const rows = db()
    .prepare("SELECT fsrs_state FROM cards WHERE lang = ? AND origin = 'core'")
    .all(lang) as { fsrs_state: string }[];

  let mastered = 0;
  for (const row of rows) {
    try {
      const card = JSON.parse(row.fsrs_state) as FsrsCard;
      if (card.state === State.Review) mastered++;
    } catch {
      /* skip unparseable row */
    }
  }
  return { mastered, total: rows.length };
}

export interface GradeResult {
  /** Pass to undoReview() to take this grade back (retry, go back, wrong grade). */
  reviewId: number;
  nextDue: string;
  intervalDays: number;
  state: number;
}

/**
 * Record a review and reschedule.
 *
 * `Grade` rather than `Rating` because FSRS won't accept Rating.Manual here —
 * a manual reschedule isn't a recall attempt.
 */
export function grade(
  cardId: number,
  rating: Grade,
  opts: { transcript?: string; elapsedMs?: number; sessionId?: number | null } = {},
): GradeResult {
  const row = db().prepare("SELECT fsrs_state FROM cards WHERE id = ?").get(cardId) as
    | { fsrs_state: string }
    | undefined;
  if (!row) throw new Error(`No card ${cardId}`);

  // ts-fsrs accepts CardInput, whose date fields tolerate ISO strings, so the
  // parsed JSON can go straight back in without manual Date rehydration.
  const stored = JSON.parse(row.fsrs_state) as FsrsCard;
  const now = new Date();
  const { card: next } = scheduler.next(stored, now, rating);

  const tx = db();
  tx.prepare("UPDATE cards SET fsrs_state = ?, due = ? WHERE id = ?").run(
    JSON.stringify(next),
    toSqlite(next.due),
    cardId,
  );
  const { lastInsertRowid: reviewId } = tx
    .prepare(
      "INSERT INTO reviews (card_id, session_id, rating, transcript, elapsed_ms, prev_state) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(cardId, opts.sessionId ?? null, rating, opts.transcript ?? null, opts.elapsedMs ?? 0, row.fsrs_state);

  return {
    reviewId,
    nextDue: next.due.toISOString(),
    intervalDays: next.scheduled_days,
    state: next.state,
  };
}

/**
 * Take a grade back: the card returns to its schedule from before that review
 * and the review row is deleted, so a retried or re-graded card counts once.
 * Only the card's latest review can be undone (an older one would rewind later reviews).
 */
export function undoReview(reviewId: number): void {
  const r = db()
    .prepare(
      "SELECT card_id, prev_state FROM reviews WHERE id = ? AND id = (SELECT MAX(id) FROM reviews r2 WHERE r2.card_id = reviews.card_id)",
    )
    .get(reviewId) as { card_id: number; prev_state: string | null } | undefined;
  if (!r?.prev_state) return;
  const prev = JSON.parse(r.prev_state) as FsrsCard;
  db().prepare("UPDATE cards SET fsrs_state = ?, due = ? WHERE id = ?").run(r.prev_state, toSqlite(new Date(prev.due)), r.card_id);
  db().prepare("DELETE FROM reviews WHERE id = ?").run(reviewId);
}

/**
 * Turn a spoken answer into an FSRS rating.
 *
 * Deliberately lenient about accents and punctuation: the speech recognizer
 * supplies those, not you, so penalising them would grade the recognizer rather
 * than your recall. Word-level accuracy is what we actually care about.
 */
export function ratingFromSpokenAnswer(said: string, target: string): Grade {
  const a = normalize(said);
  const b = normalize(target);

  if (!a) return Rating.Again;
  if (a === b) return Rating.Easy;

  const saidWords = a.split(" ").filter(Boolean);
  const targetWords = b.split(" ").filter(Boolean);
  if (targetWords.length === 0) return Rating.Again;

  const remaining = [...saidWords];
  let hits = 0;
  for (const w of targetWords) {
    const i = remaining.indexOf(w);
    if (i !== -1) {
      hits++;
      remaining.splice(i, 1);
    }
  }
  const coverage = hits / targetWords.length;

  if (coverage >= 0.95) return Rating.Easy;
  if (coverage >= 0.75) return Rating.Good;
  if (coverage >= 0.45) return Rating.Hard;
  return Rating.Again;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .replace(/['’]/g, "' ") // treat elision as a word boundary: j'ai -> j' ai
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toSqlite(d: Date): string {
  // 'YYYY-MM-DD HH:MM:SS' in UTC, matching SQLite's datetime('now') so the
  // string comparison in the due query is valid.
  return d.toISOString().replace("T", " ").slice(0, 19);
}
