import type { LanguagePack } from "./languages/types";

/**
 * Minimal pairs: two words that differ by one sound (tu/tout, vin/vais).
 * Built from the pack's phoneme trouble spots, whose examples already name the
 * word each target gets confused with, as "word (gloss)".
 */
export interface MinimalPair {
  troubleSpot: string;
  label: string;
  a: { word: string; gloss: string };
  b: { word: string; gloss: string };
}

export function minimalPairs(pack: LanguagePack): MinimalPair[] {
  return pack.troubleSpots
    .filter((t) => t.kind === "phoneme")
    .flatMap((t) =>
      t.examples
        .filter((e) => e.confusedWith)
        .map((e) => {
          const m = /^(.+?)\s*(?:\((.*)\))?$/.exec(e.confusedWith!.trim())!;
          return {
            troubleSpot: t.id,
            label: t.label,
            a: { word: e.target, gloss: e.gloss },
            b: { word: m[1], gloss: m[2] ?? "" },
          };
        }),
    );
}

/** Which of the two words the recognizer heard, if either. */
export function whichWordHeard(transcript: string, pair: MinimalPair): "a" | "b" | null {
  const words = norm(transcript).split(/[^\p{L}]+/u);
  // Check b first: when one word contains the other (un/une), the longer one wins.
  const [first, second] = pair.b.word.length >= pair.a.word.length ? (["b", "a"] as const) : (["a", "b"] as const);
  for (const side of [first, second]) {
    if (words.includes(norm(pair[side].word))) return side;
  }
  return null;
}

function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}
