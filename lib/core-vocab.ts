import { anthropic, cachedSystem, costUsd, EFFORT, getModel } from "./anthropic";
import { loadFrequencyList } from "./frequency";
import type { LanguagePack } from "./languages/types";
import { addCard } from "./srs";
import { db } from "./db";

/**
 * The frequency-core deck: the first ~1,000 content words, drilled with FSRS
 * before conversation unlocks. Each word needs a short gloss and an example
 * sentence before it can be a flashcard — the frequency list intentionally
 * ships without glosses (see fetch-frequency.mjs), so this generates them
 * once per word and caches the result as a card.
 */

const BATCH_SIZE = 50;
export const CORE_DECK_SIZE = 1000;

const GLOSS_SCHEMA = {
  type: "object",
  properties: {
    glosses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          word: { type: "string" },
          gloss: { type: "string", description: "2-4 word English gloss, the single most common sense." },
          example: { type: "string", description: "One short, natural example sentence using the word." },
        },
        required: ["word", "gloss", "example"],
        additionalProperties: false,
      },
    },
  },
  required: ["glosses"],
  additionalProperties: false,
} as const;

export interface SeedProgress {
  added: number;
  skipped: number;
  total: number;
  costUsd: number;
}

/**
 * Seed any missing frequency-core cards. Idempotent — already-seeded words are
 * skipped, so calling this again just tops up whatever's left.
 */
export async function ensureCoreDeck(pack: LanguagePack, targetCount = CORE_DECK_SIZE): Promise<SeedProgress> {
  const list = loadFrequencyList(pack)
    .filter((e) => !e.isFunctionWord)
    .slice(0, targetCount);

  const existing = new Set(
    (
      db()
        .prepare("SELECT back FROM cards WHERE lang = ? AND origin = 'core'")
        .all(pack.code) as { back: string }[]
    ).map((r) => r.back),
  );

  const missing = list.filter((e) => !existing.has(e.word));
  let added = 0;
  let totalCost = 0;

  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batch = missing.slice(i, i + BATCH_SIZE);
    const words = batch.map((e) => e.word);

    const res = await anthropic().messages.create({
      model: getModel(),
      max_tokens: 4000,
      system: cachedSystem(
        `You are building vocabulary flashcards for a learner of ${pack.name}. For each word, give a ` +
          "short natural English gloss and one short natural example sentence that uses the word in a " +
          "common, everyday context.",
      ),
      output_config: {
        effort: EFFORT.generation,
        format: { type: "json_schema", schema: GLOSS_SCHEMA },
      },
      messages: [{ role: "user", content: `Words: ${words.join(", ")}` }],
    });

    totalCost += costUsd(res.usage);
    const text = res.content.find((b) => b.type === "text")?.text;
    if (!text) continue;

    const parsed = JSON.parse(text) as { glosses: { word: string; gloss: string; example: string }[] };
    for (const g of parsed.glosses) {
      addCard({
        lang: pack.code,
        type: "vocab",
        front: g.gloss,
        back: g.word,
        hint: g.example,
        origin: "core",
      });
      added++;
    }
  }

  return { added, skipped: list.length - missing.length, total: list.length, costUsd: totalCost };
}
