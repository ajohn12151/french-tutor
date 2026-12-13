import Anthropic from "@anthropic-ai/sdk";
import type { LanguagePack, SkillScores } from "./languages/types";

export const MODEL = "claude-opus-5";

/**
 * Opus 5 pricing, $ per million tokens. Cache writes bill at 1.25x input,
 * cache reads at 0.1x. Used only for the cost readout on the progress screen —
 * there's no billing logic depending on it.
 */
const PRICE = { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 } as const;

let _client: Anthropic | null = null;

export function anthropic(): Anthropic {
  if (!_client) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error(
        "ANTHROPIC_API_KEY is not set. Copy .env.local.example to .env.local and add your key " +
          "from https://console.anthropic.com/settings/keys",
      );
    }
    _client = new Anthropic();
  }
  return _client;
}

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

export function costUsd(u: Usage): number {
  const m = 1_000_000;
  return (
    (u.input_tokens * PRICE.input +
      u.output_tokens * PRICE.output +
      (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite +
      (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead) /
    m
  );
}

/**
 * Effort presets, chosen per call site rather than globally.
 *
 * Conversation turns run at "low" because latency IS the product — a tutor that
 * takes four seconds to answer isn't a conversation. Thinking is deliberately
 * left at its default (on) rather than disabled: on Opus 5, disabling thinking
 * can leak reasoning into the spoken response, which the synthesizer would then
 * read aloud. Low effort gets the latency without that failure mode.
 *
 * Analysis runs at "high" because you're not waiting on it and the quality of
 * error detection determines what gets drilled for weeks afterward.
 */
export const EFFORT = {
  conversation: "low",
  analysis: "high",
  placement: "high",
  generation: "medium",
} as const;

export interface LearnerContext {
  cefr: string;
  skills: Partial<SkillScores>;
  goals?: string;
  /** Recent recurring mistakes, so the tutor can steer toward them. */
  weakSpots?: string[];
}

/**
 * The cached prefix.
 *
 * Everything here is byte-stable across a whole session and across sessions
 * that share a learner profile, so it caches cleanly. Volatile content — the
 * scenario, the transcript — is deliberately kept OUT of this and passed after
 * the cache breakpoint. Opus 5's minimum cacheable prefix is 512 tokens, which
 * the persona plus rules plus trouble spots clears comfortably.
 */
export function buildSystemPrefix(pack: LanguagePack, learner: LearnerContext): string {
  const troubleSpots = pack.troubleSpots
    .map((t) => `- ${t.label}: ${t.description}`)
    .join("\n");

  const skills = Object.entries(learner.skills)
    .map(([k, v]) => `${k} ${v}/100`)
    .join(", ");

  return [
    pack.promptFragments.tutorPersona,
    "",
    pack.promptFragments.correctionRules,
    "",
    `Known difficulties for English speakers learning ${pack.name}. Watch for these, and steer the`,
    `conversation toward them when it can be done naturally:`,
    troubleSpots,
    "",
    `The learner is at CEFR level ${learner.cefr}.`,
    skills ? `Current skill estimates: ${skills}.` : "",
    learner.goals ? `Their stated goal: ${learner.goals}` : "",
    learner.weakSpots?.length
      ? `They keep getting these wrong lately: ${learner.weakSpots.join("; ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * System blocks with the cache breakpoint on the last one, so tools + system
 * cache together. Callers pass volatile content in `messages`, never here.
 */
export function cachedSystem(text: string): Anthropic.TextBlockParam[] {
  return [{ type: "text", text, cache_control: { type: "ephemeral" } }];
}
