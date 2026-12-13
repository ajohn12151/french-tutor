import { NextRequest } from "next/server";
import { createSession, endSession, getProfile } from "@/lib/store";
import { getPack } from "@/lib/languages";
import { talkGate } from "@/lib/gate";
import { db } from "@/lib/db";
import type { Scenario } from "@/lib/languages/types";

export const runtime = "nodejs";

/** Start a session. Returns its id and the scenario chosen for it. */
export async function POST(req: NextRequest) {
  const { mode = "conversation" } = (await req.json().catch(() => ({}))) as { mode?: string };
  const profile = getProfile();
  const pack = getPack(profile.lang);

  if (mode === "conversation") {
    const gate = talkGate(profile.lang);
    if (!gate.unlocked) {
      return Response.json(
        { error: "Talk is still locked. Build the frequency-core deck and log immersion hours first.", gate },
        { status: 403 },
      );
    }
  }

  const scenario = mode === "conversation" ? pickScenario(pack.scenarios, profile.cefr_level) : null;
  const sessionId = createSession({ lang: profile.lang, mode, scenarioId: null });

  return Response.json({
    sessionId,
    scenario,
    profile: { cefr: profile.cefr_level, placed: Boolean(profile.placed_at) },
  });
}

/** End a session and record how long you actually spent talking. */
export async function PATCH(req: NextRequest) {
  const { sessionId, durationS = 0, speakingS = 0 } = (await req.json()) as {
    sessionId: number;
    durationS?: number;
    speakingS?: number;
  };
  if (!sessionId) return Response.json({ error: "sessionId required" }, { status: 400 });

  endSession(sessionId, { durationS, speakingS });

  const row = db()
    .prepare(
      `SELECT duration_s, speaking_s, input_tokens, output_tokens,
              cache_read_tokens, cache_write_tokens
         FROM sessions WHERE id = ?`,
    )
    .get(sessionId);

  return Response.json({ ok: true, session: row });
}

/**
 * Pick the least-practised scenario at or just below the learner's level.
 * Deliberately biased toward level-appropriate rather than always-hardest:
 * comprehensible input means slightly above current ability, not far above it.
 */
function pickScenario(scenarios: Scenario[], cefr: string): Scenario | null {
  if (scenarios.length === 0) return null;

  const order = ["A0", "A1", "A2", "B1", "B2", "C1"];
  const learnerIdx = Math.max(0, order.indexOf(cefr));

  // A0 learners get A1 material — there is no A0 content and shouldn't be.
  const target = Math.max(1, learnerIdx);
  const eligible = scenarios.filter((s) => {
    const idx = order.indexOf(s.cefr);
    return idx <= target + 1 && idx >= target - 1;
  });

  const pool = eligible.length ? eligible : scenarios;

  // Rotate through them rather than repeating a favourite.
  const counts = db()
    .prepare("SELECT title, times_run FROM scenarios WHERE lang = 'fr'")
    .all() as { title: string; times_run: number }[];
  const runCount = new Map(counts.map((c) => [c.title, c.times_run]));

  pool.sort((a, b) => (runCount.get(a.title) ?? 0) - (runCount.get(b.title) ?? 0));
  return pool[0];
}
