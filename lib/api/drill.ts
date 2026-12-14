import { anthropic, cachedSystem, costUsd, EFFORT, getApiKey, getModel } from "@/lib/anthropic";
import frStarter from "@/data/fr-starter-drills.json";
import esStarter from "@/data/es-starter-drills.json";
import { getPack } from "@/lib/languages";
import { getProfile } from "@/lib/store";
import { db } from "@/lib/db";


/**
 * Material for shadowing and fast-speech decoding.
 *
 * Both modes deliberately use sentences from the learner's OWN recent
 * conversations rather than generic drill text. Shadowing a sentence you just
 * heard in context is a different exercise from shadowing a stranger's example:
 * the vocabulary is already partly activated, so the work goes into rhythm and
 * decoding rather than comprehension.
 */

const DECODE_SCHEMA = {
  type: "object",
  properties: {
    lines: {
      type: "array",
      items: {
        type: "object",
        properties: {
          careful: { type: "string", description: "The sentence as written, spelled normally." },
          fast: {
            type: "string",
            description:
              "The same sentence respelled the way it's actually said fast and casually, " +
              "so a speech synthesizer produces the contracted pronunciation.",
          },
          gloss: { type: "string", description: "Short English meaning." },
          whatChanged: {
            type: "string",
            description: "One short phrase naming the reduction, e.g. 'dropped ne, elided je'.",
          },
        },
        required: ["careful", "fast", "gloss", "whatChanged"],
        additionalProperties: false,
      },
    },
  },
  required: ["lines"],
  additionalProperties: false,
} as const;

interface DecodeLine {
  careful: string;
  fast: string;
  gloss: string;
  whatChanged: string;
}

/** Hand-written starter material, one file per language (add zh/hi here with their packs). */
const STARTERS: Record<string, { shadow: string[]; decode: DecodeLine[] }> = { fr: frStarter, es: esStarter };

export async function POST(req: Request) {
  const { mode, sessionId } = (await req.json().catch(() => ({}))) as {
    mode?: "shadow" | "decode";
    sessionId?: number;
  };

  const profile = getProfile();
  const pack = getPack(profile.lang);
  const sentences = recentTutorSentences(profile.lang, sessionId, 8);

  // Bundled starter lines: Shadow before your first conversation, Decode without a key.
  const starter = STARTERS[profile.lang];
  if (starter && (sentences.length === 0 || (mode === "decode" && !getApiKey()))) {
    return Response.json({
      lines:
        mode === "decode"
          ? starter.decode
          : starter.shadow.map((careful) => ({ careful, fast: careful, gloss: "", whatChanged: "" })),
    });
  }

  if (sentences.length === 0) {
    return Response.json({
      lines: [],
      note: "Have a conversation first — these drills use sentences from your own sessions.",
    });
  }

  // Shadowing needs no model call: you repeat the sentence exactly as spoken.
  if (mode === "shadow") {
    return Response.json({
      lines: sentences.map((careful) => ({ careful, fast: careful, gloss: "", whatChanged: "" })),
    });
  }

  try {
    const res = await anthropic().messages.create({
      model: getModel("drill"),
      max_tokens: 2000,
      system: cachedSystem(
        [
          `You respell ${pack.name} sentences to reflect fast casual speech.`,
          "",
          pack.promptFragments.fastSpeechRules,
          "",
          "The 'fast' field is fed to a speech synthesizer, so it must be spelled such that reading",
          "it aloud produces the reduced pronunciation. Use apostrophes and respelling, not IPA.",
          "Keep the meaning identical — you are changing pronunciation, not wording.",
        ].join("\n"),
      ),
      output_config: {
        effort: EFFORT.generation,
        format: { type: "json_schema", schema: DECODE_SCHEMA },
      },
      messages: [
        {
          role: "user",
          content: `Respell each of these:\n${sentences.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
        },
      ],
    });

    if (res.stop_reason === "refusal") {
      return Response.json({ error: "Request was declined." }, { status: 502 });
    }

    const text = res.content.find((b) => b.type === "text")?.text;
    if (!text) return Response.json({ error: "No drill content returned." }, { status: 502 });

    const parsed = JSON.parse(text) as { lines: DecodeLine[] };
    return Response.json({ lines: parsed.lines, costUsd: costUsd(res.usage, getModel("drill")) });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not build the drill." },
      { status: 500 },
    );
  }
}

/**
 * Pull tutor sentences from recent conversations.
 *
 * Tutor turns rather than learner turns: these are correct, natural French,
 * whereas learner turns are exactly the material we don't want to reinforce
 * by repetition.
 */
function recentTutorSentences(lang: string, sessionId: number | undefined, limit: number): string[] {
  const rows = sessionId
    ? (db().prepare("SELECT transcript FROM sessions WHERE id = ?").all(sessionId) as {
        transcript: string;
      }[])
    : (db()
        .prepare(
          `SELECT transcript FROM sessions
            WHERE lang = ? AND mode IN ('conversation','placement') AND transcript != '[]'
            ORDER BY id DESC LIMIT 5`,
        )
        .all(lang) as { transcript: string }[]);

  const out: string[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    let turns: { role: string; text: string }[];
    try {
      turns = JSON.parse(row.transcript);
    } catch {
      continue;
    }

    for (const turn of turns) {
      if (turn.role !== "tutor") continue;
      for (const sentence of splitSentences(turn.text)) {
        const key = sentence.toLowerCase();
        // Skip fragments too short to have any rhythm worth practising.
        if (sentence.split(/\s+/).length < 4) continue;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(sentence);
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
