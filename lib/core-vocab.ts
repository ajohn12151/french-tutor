import frCore from "../data/fr-core.json";
import esCore from "../data/es-core.json";
import { addCard } from "./srs";
import { db } from "./db";

/**
 * The frequency-core deck: the most common content words of each language,
 * with a gloss and an example sentence, written once and shipped in the
 * bundle (data/<lang>-core.json) so it works without an API key.
 *
 * Words are introduced a few per day in frequency order rather than all at
 * once, so Review never opens on "900 due".
 */

export interface CoreWord {
  word: string;
  gloss: string;
  example: string;
  exampleEn: string;
}

const DECKS: Record<string, { words: CoreWord[] }> = { fr: frCore, es: esCore };

export const NEW_PER_DAY_KEY = "tutor.coreNewPerDay";
export const NEW_PER_DAY_OPTIONS = [5, 10, 15, 20, 30];
const DEFAULT_NEW_PER_DAY = 15;

export function newPerDay(): number {
  const v = Number(typeof localStorage === "undefined" ? NaN : localStorage.getItem(NEW_PER_DAY_KEY));
  return NEW_PER_DAY_OPTIONS.includes(v) ? v : DEFAULT_NEW_PER_DAY;
}

export function coreDeck(lang: string): CoreWord[] {
  return DECKS[lang]?.words ?? [];
}

function coreWords(lang: string, since?: string): string[] {
  const rows = db()
    .prepare(
      `SELECT back FROM cards WHERE lang = ? AND origin = 'core'${since ? " AND created_at >= ?" : ""}`,
    )
    .all(...(since ? [lang, since] : [lang])) as { back: string }[];
  return rows.map((r) => r.back);
}

/** Local midnight as SQLite's UTC 'YYYY-MM-DD HH:MM:SS', to compare with created_at. */
function localMidnightUtc(now: Date): string {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.toISOString().replace("T", " ").slice(0, 19);
}

export interface CoreProgress {
  /** Deck words that have become cards so far. */
  introduced: number;
  total: number;
  /** Today's new words, in frequency order. */
  today: CoreWord[];
}

/**
 * Turn today's share of the deck into cards (idempotent: safe to call on
 * every visit) and return what was introduced today.
 */
export function introduceToday(lang: string, perDay = newPerDay(), now = new Date()): CoreProgress {
  const deck = coreDeck(lang);
  const have = new Set(coreWords(lang));
  const since = localMidnightUtc(now);
  let room = perDay - coreWords(lang, since).length;

  for (const w of deck) {
    if (room <= 0) break;
    if (have.has(w.word)) continue;
    addCard({
      lang,
      type: "vocab",
      front: w.gloss,
      back: w.word,
      hint: `${w.example} (${w.exampleEn})`,
      origin: "core",
    });
    have.add(w.word);
    room--;
  }

  const todays = new Set(coreWords(lang, since));
  return {
    introduced: deck.filter((w) => have.has(w.word)).length,
    total: deck.length,
    today: deck.filter((w) => todays.has(w.word)),
  };
}
