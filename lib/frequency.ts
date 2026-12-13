import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { db } from "./db";
import type { FrequencyEntry, LanguagePack } from "./languages/types";

/**
 * Server-only access to the frequency list.
 *
 * Kept out of the LanguagePack object on purpose: the list is ~100KB and any
 * client component that transitively imported the pack would ship the whole
 * thing to the browser for no reason.
 */

interface FrequencyFile {
  source: string;
  license: string;
  count: number;
  words: FrequencyEntry[];
}

const cache = new Map<string, FrequencyEntry[]>();

export function loadFrequencyList(pack: LanguagePack): FrequencyEntry[] {
  if (!pack.frequencyFile) return [];

  const cached = cache.get(pack.code);
  if (cached) return cached;

  const file = path.join(process.cwd(), "data", pack.frequencyFile);
  if (!existsSync(file)) {
    // Not fatal — the app works without it, it just can't report coverage.
    console.warn(
      `[frequency] ${pack.frequencyFile} is missing. Run: node scripts/fetch-frequency.mjs`,
    );
    return [];
  }

  const parsed = JSON.parse(readFileSync(file, "utf8")) as FrequencyFile;
  cache.set(pack.code, parsed.words);
  return parsed.words;
}

export interface CoverageReport {
  /** How many of the top-N frequency words you've produced at least once. */
  known: number;
  total: number;
  /**
   * Share of running words in ordinary conversation these cover, using the
   * corpus counts themselves rather than a rule of thumb.
   */
  estimatedCoverage: number;
  /** The next few content words worth learning, highest frequency first. */
  nextUp: string[];
}

/**
 * Estimate vocabulary coverage from words you've actually used in sessions.
 *
 * Deliberately based on production, not exposure: having heard a word in a
 * tutor turn is not evidence you can use it, and the whole app is built around
 * that distinction.
 */
export function coverage(pack: LanguagePack, topN = 1000): CoverageReport {
  const list = loadFrequencyList(pack).slice(0, topN);
  if (list.length === 0) {
    return { known: 0, total: 0, estimatedCoverage: 0, nextUp: [] };
  }

  const rows = db()
    .prepare("SELECT transcript FROM sessions WHERE lang = ? AND transcript != '[]'")
    .all(pack.code) as { transcript: string }[];

  const produced = new Set<string>();
  for (const row of rows) {
    let turns: { role: string; text: string }[];
    try {
      turns = JSON.parse(row.transcript);
    } catch {
      continue;
    }
    for (const turn of turns) {
      if (turn.role !== "learner") continue;
      for (const w of tokenize(turn.text)) produced.add(w);
    }
  }

  let known = 0;
  let knownWeight = 0;
  let totalWeight = 0;
  const nextUp: string[] = [];

  for (const entry of list) {
    totalWeight += entry.count;
    // Both sides go through the same normalizer, or accented list entries
    // ("être", "à") could never match anything you said.
    if (produced.has(normalizeWord(entry.word))) {
      known++;
      knownWeight += entry.count;
    } else if (!entry.isFunctionWord && nextUp.length < 12) {
      nextUp.push(entry.word);
    }
  }

  return {
    known,
    total: list.length,
    estimatedCoverage: totalWeight > 0 ? knownWeight / totalWeight : 0,
    nextUp,
  };
}

/**
 * Lowercase and strip accents. Applied to BOTH the corpus words and your spoken
 * words so they can actually match — speech recognizers are inconsistent about
 * accents, and penalising that would measure the recognizer, not you.
 */
function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

function tokenize(text: string): string[] {
  return normalizeWord(text)
    .replace(/['’]/g, " ") // elision is a word boundary: j'ai -> j ai
    .split(/[^\p{L}-]+/u)
    .map((w) => w.replace(/^-+|-+$/g, ""))
    .filter(Boolean);
}
