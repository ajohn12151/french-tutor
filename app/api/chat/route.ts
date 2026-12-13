import { NextRequest } from "next/server";
import { anthropic, buildSystemPrefix, cachedSystem, costUsd, EFFORT, MODEL } from "@/lib/anthropic";
import { getPack } from "@/lib/languages";
import { appendTurn, getProfile, recentWeakSpots, recordUsage } from "@/lib/store";
import type { TurnRecord } from "@/lib/store";

export const runtime = "nodejs";

interface ChatBody {
  sessionId: number;
  /** The learner's latest utterance, as transcribed. */
  utterance: string;
  /** Full conversation so far, oldest first. */
  history: TurnRecord[];
  /** Scenario framing, or null for open conversation. */
  scenario?: {
    title: string;
    goal: string;
    seedPrompt: string;
  } | null;
  /** True on the first turn — the tutor opens rather than responding. */
  opening?: boolean;
}

export async function POST(req: NextRequest) {
  let body: ChatBody;
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    return Response.json({ error: "Malformed request body." }, { status: 400 });
  }

  const profile = getProfile();
  const pack = getPack(profile.lang);

  // Stable across the whole session -> caches. Anything that changes per turn
  // must stay out of here or the cache is invalidated every request.
  const prefix = buildSystemPrefix(pack, {
    cefr: profile.cefr_level,
    skills: profile.skill_scores,
    goals: profile.goals,
    weakSpots: recentWeakSpots(profile.lang),
  });

  const messages = buildMessages(body);

  let stream: ReturnType<ReturnType<typeof anthropic>["messages"]["stream"]>;
  try {
    stream = anthropic().messages.stream({
      model: MODEL,
      max_tokens: 400, // voice turns are 1-3 sentences; this is a generous ceiling
      system: cachedSystem(prefix),
      output_config: { effort: EFFORT.conversation },
      messages,
    });
  } catch (err) {
    return Response.json({ error: describeError(err) }, { status: 500 });
  }

  // Stream sentence-at-a-time so the client can start speaking the first
  // sentence while the rest is still generating. That single decision is most
  // of the difference between "feels like a conversation" and "feels like a form".
  const encoder = new TextEncoder();
  const sse = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      let full = "";
      let pending = "";

      try {
        stream.on("text", (delta: string) => {
          full += delta;
          pending += delta;
          // Flush on sentence boundaries followed by whitespace, so decimals and
          // abbreviations inside a sentence don't trigger a premature flush.
          const parts = pending.split(/(?<=[.!?…])\s+/);
          while (parts.length > 1) {
            const sentence = parts.shift()!.trim();
            if (sentence) send("sentence", { text: sentence });
          }
          pending = parts[0] ?? "";
        });

        const final = await stream.finalMessage();

        const tail = pending.trim();
        if (tail) send("sentence", { text: tail });

        if (final.stop_reason === "refusal") {
          send("error", { message: "The tutor declined to respond to that. Try rephrasing." });
        }

        // Persist both sides of the exchange only once the turn actually completed.
        if (body.utterance?.trim()) {
          appendTurn(body.sessionId, {
            role: "learner",
            text: body.utterance.trim(),
            at: new Date().toISOString(),
          });
        }
        if (full.trim()) {
          appendTurn(body.sessionId, {
            role: "tutor",
            text: full.trim(),
            at: new Date().toISOString(),
          });
        }
        recordUsage(body.sessionId, final.usage);

        send("done", {
          text: full.trim(),
          usage: {
            input: final.usage.input_tokens,
            output: final.usage.output_tokens,
            cacheRead: final.usage.cache_read_input_tokens ?? 0,
            cacheWrite: final.usage.cache_creation_input_tokens ?? 0,
            costUsd: costUsd(final.usage),
          },
        });
      } catch (err) {
        send("error", { message: describeError(err) });
      } finally {
        controller.close();
      }
    },
    cancel() {
      stream.abort();
    },
  });

  return new Response(sse, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

function buildMessages(body: ChatBody) {
  const turns = body.history.map((t) => ({
    role: t.role === "learner" ? ("user" as const) : ("assistant" as const),
    content: t.text,
  }));

  // The scenario is volatile relative to the cached prefix, so it rides in the
  // first user message rather than in `system`.
  const framing = body.scenario
    ? `[Situation: ${body.scenario.title}. ${body.scenario.seedPrompt} ` +
      `The learner's task: ${body.scenario.goal}]`
    : `[Open conversation. Pick a light everyday topic and start it.]`;

  if (body.opening || turns.length === 0) {
    return [
      {
        role: "user" as const,
        content: `${framing}\n\nOuvre la conversation en une ou deux phrases courtes.`,
      },
    ];
  }

  // Prepend framing to the first turn so it stays in context without being
  // repeated every request.
  if (turns[0]?.role === "user") {
    turns[0] = { ...turns[0], content: `${framing}\n\n${turns[0].content}` };
  } else {
    turns.unshift({ role: "user", content: framing });
  }

  if (body.utterance?.trim()) {
    turns.push({ role: "user", content: body.utterance.trim() });
  }

  return turns;
}

function describeError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes("ANTHROPIC_API_KEY")) return err.message;
    if (err.message.includes("401") || err.message.toLowerCase().includes("authentication")) {
      return "API key was rejected. Check ANTHROPIC_API_KEY in .env.local.";
    }
    if (err.message.includes("429")) return "Rate limited. Wait a moment and try again.";
    return err.message;
  }
  return "Unexpected error talking to the tutor.";
}
