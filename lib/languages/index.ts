import type { LanguagePack } from "./types";
import french from "./fr";
import spanish from "./es";

/**
 * Registry. Adding a language is: write the pack, add one line here.
 * The rest of the app only ever sees `LanguagePack`.
 */
const PACKS: Record<string, LanguagePack> = {
  fr: french,
  es: spanish,
  // zh: chinese,   // Phase 6 — needs scriptSupport { transliteration, toneMarks }
  // hi: hindi,     // Phase 6 — needs scriptSupport { transliteration }
};

export const DEFAULT_LANG = "fr";

export function getPack(code: string = DEFAULT_LANG): LanguagePack {
  const pack = PACKS[code];
  if (!pack) {
    throw new Error(
      `No language pack for "${code}". Available: ${Object.keys(PACKS).join(", ")}`,
    );
  }
  return pack;
}

export function availableLanguages(): { code: string; name: string }[] {
  return Object.values(PACKS).map((p) => ({ code: p.code, name: p.name }));
}

export type { LanguagePack };
export * from "./types";
