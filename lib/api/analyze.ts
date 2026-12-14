import { anthropic, cachedSystem, costUsd, EFFORT, getModel } from "@/lib/anthropic";
import { getPack } from "@/lib/languages";
import { SKILL_NAMES, type SkillScores } from "@/lib/languages/types";
import { getProfile, getTranscript, recordUsage, updateProfile } from "@/lib/store";
import { addCard, type CardType } from "@/lib/srs";
import { db } from "@/lib/db";


const FINDING_KINDS = [
  "gender",
  "conjugation",
  "word_order",
  "vocab_gap",
  "pronunciation",
  "avoidance",
  "register",
] as const;

const CARD_TYPES = ["vocab", "chunk", "grammar", "phoneme"] as const;

/**
 * Schema for the repair pass. Structured outputs guarantee this parses, which
 * matters because the result is written straight into the cards table.
 */
const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description: "Two sentences, addressed to the learner as 'you'. What went well, what didn't.",
    },
    taskCompleted: {
      type: "boolean",
      description: "Did the learner actually accomplish the scenario's stated goal?",
    },
    cefrObserved: { type: "string", enum: ["A0", "A1", "A2", "B1", "B2", "C1"] },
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
    findings: {
      type: "array",
      description: "At most 8. Only things worth drilling — skip trivia and one-off slips.",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: FINDING_KINDS as unknown as string[] },
          learnerSaid: {
            type: "string",
            description: "What they actually said. Empty string if this is a gap, not an error.",
          },
          target: { type: "string", description: "The correct form in the language being learned." },
          explanation: {
            type: "string",
            description: "One sentence in English. Explain the rule, not just the fix.",
          },
          troubleSpot: {
            type: "string",
            description: "Id of a known trouble spot if it matches one, else empty string.",
          },
          cardFront: {
            type: "string",
            description: "English prompt or situation that should elicit the target phrase.",
          },
          cardBack: { type: "string", description: "The phrase to produce, in the language being learned. Same as target." },
          cardType: { type: "string", enum: CARD_TYPES as unknown as string[] },
        },
        required: [
          "kind",
          "learnerSaid",
          "target",
          "explanation",
          "troubleSpot",
          "cardFront",
          "cardBack",
          "cardType",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["summary", "taskCompleted", "cefrObserved", "skillScores", "findings"],
  additionalProperties: false,
} as const;

interface Analysis {
  summary: string;
  taskCompleted: boolean;
  cefrObserved: string;
  skillScores: SkillScores;
  findings: {
    kind: string;
    learnerSaid: string;
    target: string;
    explanation: string;
    troubleSpot: string;
    cardFront: string;
    cardBack: string;
    cardType: CardType;
  }[];
}

export async function POST(req: Request) {
  const { sessionId } = (await req.json().catch(() => ({}))) as { sessionId?: number };
  if (!sessionId) return Response.json({ error: "sessionId required" }, { status: 400 });

  const row = db()
    .prepare("SELECT analyzed_at, summary FROM sessions WHERE id = ?")
    .get(sessionId) as { analyzed_at: string | null; summary: string | null } | undefined;
  if (!row) return Response.json({ error: "No such session." }, { status: 404 });

  // Analysis is not cheap and not idempotent (it creates cards). Never run twice.
  if (row.analyzed_at) {
    return Response.json({ alreadyAnalyzed: true, ...loadExisting(sessionId) });
  }

  const transcript = getTranscript(sessionId);
  const learnerTurns = transcript.filter((t) => t.role === "learner");
  if (learnerTurns.length === 0) {
    db()
      .prepare("UPDATE sessions SET analyzed_at = datetime('now'), summary = ? WHERE id = ?")
      .run("You didn't say anything this session, so there's nothing to analyse.", sessionId);
    return Response.json({ summary: "Nothing to analyse — no speech was recorded.", findings: [] });
  }

  const profile = getProfile();
  const pack = getPack(profile.lang);

  const troubleSpotIds = pack.troubleSpots.map((t) => `${t.id} (${t.label})`).join(", ");

  const system = [
    `You analyse a ${pack.name} practice conversation and extract what the learner should drill.`,
    "",
    "You are looking at a VOICE transcript produced by speech recognition. That matters:",
    "- The recognizer supplies spelling, accents, and punctuation. Never flag those as learner errors.",
    "- When the recognizer returns a real word the learner probably didn't intend, that is usually a",
    "  PRONUNCIATION signal, not a vocabulary one. If they clearly meant 'tu' and it transcribed",
    "  'tout', record a pronunciation finding, not a word-choice one.",
    "",
    "What to extract, in priority order:",
    "1. Errors that would confuse or mislead a native speaker.",
    "2. Recurring patterns — the same mistake twice matters far more than two different ones.",
    "3. Avoidance: places where the learner clearly worked around something they couldn't say.",
    "   These are invisible in the transcript unless you look for simplification, so look for it.",
    "4. Vocabulary they visibly reached for and missed.",
    "",
    "Do NOT extract: one-off slips they self-corrected, stylistic preferences, or anything a native",
    "speaker would also say casually. Fewer, better findings beat exhaustive ones — every finding",
    "becomes a flashcard the learner will see for weeks.",
    "",
    `Known trouble spot ids, for the troubleSpot field: ${troubleSpotIds}. Use an empty string if`,
    "none applies.",
    "",
    "cardFront must be an English prompt or situation specific enough that the target phrase is the",
    "natural answer. 'the word for bread' is bad; 'ask the baker for a baguette' is good.",
    "",
    "Score each skill 0-100 against CEFR expectations for a general learner, not against this",
    "session's difficulty. Be calibrated, not encouraging — inflated scores make the app useless.",
  ].join("\n");

  const dialogue = transcript
    .map((t) => `${t.role === "learner" ? "LEARNER" : "TUTOR"}: ${t.text}`)
    .join("\n");

  try {
    const res = await anthropic().messages.create({
      model: getModel("analysis"),
      max_tokens: 4000,
      system: cachedSystem(system),
      output_config: {
        effort: EFFORT.analysis,
        format: { type: "json_schema", schema: ANALYSIS_SCHEMA },
      },
      messages: [
        {
          role: "user",
          content: `Learner's current level: ${profile.cefr_level}\n\nTranscript:\n${dialogue}`,
        },
      ],
    });

    if (res.stop_reason === "refusal") {
      return Response.json({ error: "Analysis was declined." }, { status: 502 });
    }

    const text = res.content.find((b) => b.type === "text")?.text;
    if (!text) return Response.json({ error: "Analysis returned nothing." }, { status: 502 });

    const analysis = JSON.parse(text) as Analysis;
    recordUsage(sessionId, res.usage);

    const created = persist(sessionId, profile.lang, analysis);
    applySkillUpdate(profile.skill_scores, analysis);

    return Response.json({
      summary: analysis.summary,
      taskCompleted: analysis.taskCompleted,
      cefrObserved: analysis.cefrObserved,
      skillScores: analysis.skillScores,
      findings: analysis.findings,
      cardsCreated: created,
      costUsd: costUsd(res.usage, getModel("analysis")),
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Analysis failed." },
      { status: 500 },
    );
  }
}

function persist(sessionId: number, lang: string, analysis: Analysis): number {
  let created = 0;

  for (const f of analysis.findings.slice(0, 8)) {
    if (!f.target?.trim() || !f.cardFront?.trim()) continue;

    const cardId = addCard({
      lang,
      type: CARD_TYPES.includes(f.cardType) ? f.cardType : "chunk",
      front: f.cardFront.trim(),
      back: (f.cardBack || f.target).trim(),
      hint: f.explanation?.trim() || null,
      troubleSpot: f.troubleSpot?.trim() || null,
      sourceSessionId: sessionId,
    });
    created++;

    db()
      .prepare(
        `INSERT INTO errors (session_id, kind, learner_said, target, explanation, trouble_spot, card_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sessionId,
        FINDING_KINDS.includes(f.kind as (typeof FINDING_KINDS)[number]) ? f.kind : "vocab_gap",
        f.learnerSaid?.trim() || null,
        f.target.trim(),
        f.explanation?.trim() || "",
        f.troubleSpot?.trim() || null,
        cardId,
      );
  }

  db()
    .prepare("UPDATE sessions SET analyzed_at = datetime('now'), summary = ? WHERE id = ?")
    .run(analysis.summary, sessionId);

  return created;
}

/**
 * Move skill scores toward the new observation instead of replacing them.
 * A single bad session shouldn't tank your level, and a single good one
 * shouldn't promote you.
 */
function applySkillUpdate(current: SkillScores, analysis: Analysis): void {
  const ALPHA = 0.3;
  const next: Partial<SkillScores> = {};
  for (const name of SKILL_NAMES) {
    const observed = analysis.skillScores?.[name];
    if (typeof observed !== "number" || !Number.isFinite(observed)) continue;
    next[name] = Math.round(current[name] * (1 - ALPHA) + Math.max(0, Math.min(100, observed)) * ALPHA);
  }
  updateProfile({ skill_scores: next });
}

function loadExisting(sessionId: number) {
  const session = db().prepare("SELECT summary FROM sessions WHERE id = ?").get(sessionId) as {
    summary: string | null;
  };
  const findings = db()
    .prepare(
      `SELECT kind, learner_said AS learnerSaid, target, explanation, trouble_spot AS troubleSpot
         FROM errors WHERE session_id = ? ORDER BY id`,
    )
    .all(sessionId);
  return { summary: session?.summary ?? "", findings };
}
