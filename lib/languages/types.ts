/**
 * The seam that keeps this app from being French-only.
 *
 * Everything language-specific lives in a pack. Adding Spanish is writing
 * `es.ts`; nothing in the app layer changes. Chinese and Hindi additionally
 * need `scriptSupport`, which is why it exists on the interface now rather
 * than being retrofitted later.
 */

export type Cefr = "A0" | "A1" | "A2" | "B1" | "B2" | "C1";

export const CEFR_ORDER: Cefr[] = ["A0", "A1", "A2", "B1", "B2", "C1"];

/** The five things we track independently, because they move at different rates. */
export type SkillName = "listening" | "speaking" | "grammar" | "vocab" | "pronunciation";

export const SKILL_NAMES: SkillName[] = [
  "listening",
  "speaking",
  "grammar",
  "vocab",
  "pronunciation",
];

export type SkillScores = Record<SkillName, number>; // 0-100

/**
 * A known, named difficulty for speakers of the learner's L1. These are
 * first-class: they get drilled deliberately and tracked over time, rather
 * than being corrected incidentally when they happen to come up.
 */
export interface TroubleSpot {
  id: string;
  label: string;
  /** What goes wrong, in plain English — shown to you in feedback. */
  description: string;
  kind: "phoneme" | "prosody" | "grammar" | "listening";
  /** Minimal pairs or example sentences that isolate the difficulty. */
  examples: { target: string; gloss: string; confusedWith?: string }[];
  /** Roughly when this becomes worth drilling. */
  fromLevel: Cefr;
}

/** A real-world task, not a fictional roleplay. */
export interface Scenario {
  slug: string;
  cefr: Cefr;
  title: string;
  /** What YOU have to accomplish. Stated in English so it's unambiguous. */
  goal: string;
  /** How we know the task actually succeeded — checked by the analysis pass. */
  completionCondition: string;
  /** Who Claude plays and how they behave. Injected into the system prompt. */
  seedPrompt: string;
  targetSkills: SkillName[];
}

export interface FrequencyEntry {
  rank: number;
  word: string;
  count: number;
  /**
   * Function words are learned structurally rather than as vocabulary, so
   * drills weight toward content words even though function words dominate
   * the raw frequency ordering.
   */
  isFunctionWord: boolean;
}

export interface LanguagePack {
  code: string; // "fr"
  name: string; // "French"
  /** BCP-47 tag for SpeechRecognition and speechSynthesis. */
  bcp47: string; // "fr-FR"

  /** FSI category — sets honest expectations about total hours required. */
  fsiCategory: 1 | 2 | 3 | 4;
  hoursToConversational: [number, number];

  troubleSpots: TroubleSpot[];
  scenarios: Scenario[];

  /**
   * Filename under data/ holding this language's frequency list, or null if
   * one hasn't been sourced yet. Deliberately a filename rather than the data
   * itself: the list is ~100KB and must never be bundled into the client. Load
   * it server-side with `loadFrequencyList()` from lib/frequency.ts.
   */
  frequencyFile: string | null;

  promptFragments: {
    /** Who the tutor is and how they speak. Goes in the cached prefix. */
    tutorPersona: string;
    /** When and how to correct. Goes in the cached prefix. */
    correctionRules: string;
    /** How to render fast, natural, contracted speech for decode mode. */
    fastSpeechRules: string;
  };

  /** Only needed by languages with a non-Latin script or lexical tone. */
  scriptSupport?: {
    transliteration: boolean;
    toneMarks: boolean;
    /** e.g. "pinyin", "IAST" — what the transliteration column holds. */
    scheme?: string;
  };
}
