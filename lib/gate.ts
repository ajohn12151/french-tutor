import { coreMastery } from "./srs";
import { coreDeck } from "./core-vocab";
import { getProfile, totalImmersionMinutes } from "./store";

/**
 * Whether speaking practice (Talk) is unlocked yet.
 *
 * Per the comprehension-before-production method this app follows: you never
 * speak above what you understand. Mastering the frequency-core deck is the
 * in-app proxy for "understood hours" of vocabulary; the immersion log is the
 * proxy for understood hours of connected speech. Both are required, except
 * when Placement already shows real comprehension (a language you didn't
 * start from zero) — same rule for everyone, just a different starting point.
 */

export const GATE_CONFIG = {
  /** Fraction of the frequency-core deck that must be at FSRS State.Review. */
  coreFractionRequired: 0.8,
  /** Minutes of self-logged external immersion required. */
  minImmersionMinutes: 20 * 60,
};

export interface GateStatus {
  unlocked: boolean;
  reason: "placement_credit" | "demo" | "threshold_met" | "open";
  coreMastered: number;
  coreTotal: number;
  immersionMinutes: number;
  requiredImmersionMinutes: number;
}

export function talkGate(lang: string): GateStatus {
  const profile = getProfile();
  const core = coreMastery(lang);
  const mastered = core.mastered;
  // Measured against the whole bundled deck, not just the words introduced so far.
  const total = Math.max(core.total, coreDeck(lang).length);
  const immersionMinutes = totalImmersionMinutes(lang);

  // Placement measured real comprehension already — a language you didn't
  // start from zero clears the gate immediately, same as everyone else would
  // once their numbers catch up.
  const placementCredit = Boolean(profile.placed_at && profile.cefr_level !== "A0");
  if (placementCredit || profile.demo_unlocked) {
    return {
      unlocked: true,
      reason: placementCredit ? "placement_credit" : "demo",
      coreMastered: mastered,
      coreTotal: total,
      immersionMinutes,
      requiredImmersionMinutes: GATE_CONFIG.minImmersionMinutes,
    };
  }

  const coreOk = total > 0 && mastered / total >= GATE_CONFIG.coreFractionRequired;
  const immersionOk = immersionMinutes >= GATE_CONFIG.minImmersionMinutes;

  // Talk is open from day one: the tutor scales down to beginners (see
  // levelCoaching in lib/anthropic.ts), and talking early is what people come
  // for. The numbers above are still shown as progress, not as a lock.
  return {
    unlocked: true,
    reason: coreOk && immersionOk ? "threshold_met" : "open",
    coreMastered: mastered,
    coreTotal: total,
    immersionMinutes,
    requiredImmersionMinutes: GATE_CONFIG.minImmersionMinutes,
  };
}
