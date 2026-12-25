import { anthropic, cachedSystem, costUsd, EFFORT, getModel } from "@/lib/anthropic";
import { getPack } from "@/lib/languages";
import type { SkillScores } from "@/lib/languages/types";
import { getProfile, getTranscript, recordUsage, updateProfile } from "@/lib/store";
import { db } from "@/lib/db";


/**
 * Placement: a short spoken conversation that escalates until the learner
 * breaks down, then scores where that happened.
 *
 * Escalation is the whole design. A fixed-difficulty test tells you whether
 * someone passed it, not where their ceiling is — and the ceiling is what we
 * need in order to pitch conversations at the right level.
 */

const PLACEMENT_SCHEMA = {
  type: "object",
  properties: {
    cefr: { type: "string", enum: ["A0", "A1", "A2", "B1", "B2", "C1"] },
    confidence: {
      type: "string",
      enum: ["low", "medium", "high"],
      description: "low if the learner said too little to judge.",
    },
    skillScores: {
      type: "object",
      properties: {
        listening: { type: "integer" },
        speaking: { type: "integer" },
        grammar: { type: "integer" },
        vocab: { type: "integer" },
        pronunciation: { type: "integer" },
      },
      required: ["listening", "speaking", "grammar", "vocab", "pronunciation"],
      additionalProperties: false,
    },
    ceiling: {
      type: "string",
      description: "One sentence: the specific point where they started to struggle.",
    },
    summary: {
      type: "string",
      description: "Two or three sentences to the learner, as 'you'. Direct, not flattering.",
    },
    startWith: {
      type: "string",
      description: "One sentence: what they should work on first.",
    },
  },
  required: ["cefr", "confidence", "skillScores", "ceiling", "summary", "startWith"],
  additionalProperties: false,
} as const;

interface PlacementResult {
  cefr: string;
  confidence: "low" | "medium" | "high";
  skillScores: SkillScores;
  ceiling: string;
  summary: string;
  startWith: string;
}

/** Start a placement session. */
export async function PUT() {
  const profile = getProfile();
  const res = db()
    .prepare("INSERT INTO sessions (lang, mode) VALUES (?, 'placement')")
    .run(profile.lang);
  return Response.json({ sessionId: Number(res.lastInsertRowid) });
}

/** Score a finished placement conversation. */
export async function POST(req: Request) {
  const { sessionId } = (await req.json().catch(() => ({}))) as { sessionId?: number };
  if (!sessionId) return Response.json({ error: "sessionId required" }, { status: 400 });

  const transcript = getTranscript(sessionId);
  const learnerTurns = transcript.filter((t) => t.role === "learner");

  if (learnerTurns.length === 0) {
    return Response.json(
      { error: "You didn't say anything, so there's nothing to place you against." },
      { status: 400 },
    );
  }

  const profile = getProfile();
  const pack = getPack(profile.lang);

  const system = [
    `You are placing a learner of ${pack.name} on the CEFR scale from a short spoken conversation.`,
    "",
    "The transcript comes from speech recognition. Spelling, accents, and punctuation were supplied",
    "by the recognizer, not the learner. Never treat them as evidence about the learner's ability.",
    'A LEARNER line of "(silence)" means they said nothing that turn: count it as not understanding or',
    "not being able to answer at that difficulty.",
    "",
    "Judge from:",
    "- How much they produced unprompted, versus one-word answers.",
    "- Tense and structure range. Present-only is A1-A2; comfortable past narration suggests B1.",
    "- Whether they recovered from difficulty or simply stopped.",
    "- Whether they understood the tutor's questions without repetition (a listening signal).",
    "- Where a real recognition mismatch suggests a pronunciation problem rather than a lexical one.",
    "",
    "Be calibrated and slightly conservative. An inflated placement produces conversations the",
    "learner can't follow, which is worse than one that's a little too easy. If they said very",
    "little, return low confidence and place low — do not guess generously.",
    "",
    "Score each skill 0-100 against general CEFR expectations, not relative to this conversation.",
  ].join("\n");

  const dialogue = transcript
    .map((t) => `${t.role === "learner" ? "LEARNER" : "TUTOR"}: ${t.text}`)
    .join("\n");

  try {
    const res = await anthropic().messages.create({
      model: getModel("placement"),
      max_tokens: 2000,
      system: cachedSystem(system),
      output_config: {
        effort: EFFORT.placement,
        format: { type: "json_schema", schema: PLACEMENT_SCHEMA },
      },
      messages: [{ role: "user", content: `Transcript:\n${dialogue}` }],
    });

    if (res.stop_reason === "refusal") {
      return Response.json({ error: "Placement was declined." }, { status: 502 });
    }

    const text = res.content.find((b) => b.type === "text")?.text;
    if (!text) return Response.json({ error: "Placement returned nothing." }, { status: 502 });

    const result = JSON.parse(text) as PlacementResult;
    recordUsage(sessionId, res.usage);

    // A low-confidence placement still sets a level — but it's flagged, and the
    // next placement will overwrite it once there's more to go on.
    updateProfile({
      cefr_level: result.cefr,
      skill_scores: result.skillScores,
      placed_at: new Date().toISOString(),
    });

    db()
      .prepare(
        "UPDATE sessions SET analyzed_at = datetime('now'), summary = ?, ended_at = datetime('now') WHERE id = ?",
      )
      .run(result.summary, sessionId);

    return Response.json({ ...result, costUsd: costUsd(res.usage, getModel("placement")) });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Placement failed." },
      { status: 500 },
    );
  }
}
