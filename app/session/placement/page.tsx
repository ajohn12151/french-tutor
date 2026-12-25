"use client";

import { activePack } from "@/lib/store";
import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSpeech, waitForVoices } from "@/lib/speech";
import { SILENCE, useVoiceLoop, type Turn } from "@/lib/useVoiceLoop";
import Echo, { type Mood } from "@/app/Echo";
import { VoiceCheck } from "@/app/Lesson";
import { Close } from "@/app/icons";

/** BCP-47 tag of the active language, read at call time (the DB loads after import). */
const lang = () => activePack().bcp47;

/**
 * Stop after this many learner turns. Long enough to find a ceiling, short
 * enough that a complete beginner isn't put through ten minutes of failing.
 */
const MAX_LEARNER_TURNS = 8;

const PLACEMENT_SCENARIO = {
  title: "Placement",
  goal: "Just talk. It gets harder each turn, and where it gets too hard is your level.",
  seedPrompt:
    "You are running a placement conversation. Start extremely simple: greet them and ask their " +
    "name. Then escalate deliberately, one step per turn: present tense small talk, then past " +
    "tense narration, then an opinion question, then a hypothetical. Escalate faster if they " +
    "answer fluently; drop back one step if they visibly struggle, then try once more. Never " +
    "explain that this is a test, never comment on their level, never correct them, and never " +
    "switch to English. Keep every turn to one or two short sentences.",
};

interface Result {
  cefr: string;
  confidence: "low" | "medium" | "high";
  ceiling: string;
  summary: string;
  startWith: string;
  error?: string;
}

export default function PlacementPage() {
  const [stage, setStage] = useState<"intro" | "talking" | "scoring" | "done" | "error">("intro");
  const [result, setResult] = useState<Result | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const sessionIdRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const finishedRef = useRef(false);

  const countLearnerTurns = (turns: Turn[]) => turns.filter((t) => t.role === "learner").length;
  const countSpoken = (turns: Turn[]) => turns.filter((t) => t.role === "learner" && t.text !== SILENCE).length;

  const loop = useVoiceLoop({
    lang: lang(),
    silenceTimeoutMs: 3000, // beginners pause a lot; don't cut them off
    onSilence: "continue", // not knowing is an answer: the tutor makes it easier and goes on
    shouldContinue: (turns) => countLearnerTurns(turns) < MAX_LEARNER_TURNS,
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    // The page itself scrolls once the conversation is longer than the screen.
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
  }, [loop.turns, loop.interim]);

  const score = useCallback(async () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    loop.stop();
    setStage("scoring");

    try {
      const res = await apiFetch("/api/placement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionIdRef.current }),
      });
      const data = (await res.json()) as Result;
      if (!res.ok || data.error) throw new Error(data.error ?? "Scoring failed.");
      setResult(data);
      setStage("done");
    } catch (err) {
      setBootError(err instanceof Error ? err.message : "Scoring failed.");
      setStage("error");
    }
  }, [loop]);

  // When the loop stops on its own (turn cap or silence), score automatically.
  useEffect(() => {
    if (stage !== "talking") return;
    if (loop.phase !== "paused") return;
    if (countSpoken(loop.turns) === 0) return;
    void score();
  }, [loop.phase, loop.turns, stage, score]);

  const begin = useCallback(async () => {
    const speech = getSpeech();
    if (!speech.canListen || !speech.canSpeak) {
      setBootError(
        "This browser can't do speech. Use Chrome, Edge, or Safari 14.5+, on localhost or HTTPS.",
      );
      setStage("error");
      return;
    }

    await waitForVoices();

    try {
      const res = await apiFetch("/api/placement", { method: "PUT" });
      const data = (await res.json()) as { sessionId: number };
      sessionIdRef.current = data.sessionId;
      setStage("talking");
      await loop.start({ sessionId: data.sessionId, scenario: PLACEMENT_SCENARIO, opening: true });
    } catch (err) {
      setBootError(err instanceof Error ? err.message : "Could not start placement.");
      setStage("error");
    }
  }, [loop]);

  const spoken = countLearnerTurns(loop.turns);
  const said = countSpoken(loop.turns);
  const mood: Mood =
    loop.phase === "listening" ? (loop.interim ? "hearing" : "listening") : loop.phase === "tutor" ? "speaking" : "thinking";
  const error = bootError ?? loop.error;

  return (
    <>
      <div className="lessonbar">
        <Link href="/" className="close" aria-label="Leave placement">
          <Close />
        </Link>
        <div className="meter" role="progressbar" aria-label="Placement progress" aria-valuenow={spoken} aria-valuemax={MAX_LEARNER_TURNS}>
          <i style={{ width: `${Math.max((spoken / MAX_LEARNER_TURNS) * 100, 3)}%`, "--fill": "var(--sun)" } as React.CSSProperties} />
        </div>
        <span className="count">
          {spoken}/{MAX_LEARNER_TURNS}
        </span>
      </div>

      {error && <div className="banner error">{error}</div>}
      <VoiceCheck />

      {stage === "intro" && (
        <>
          <div className="prompt">
            <Echo mood="happy" />
            <div>
              <h2>Find your level</h2>
              <p className="meta">About five minutes, all spoken.</p>
            </div>
          </div>
          <div className="card">
            <p>
              Echo starts with something easy and asks a little more each turn. It&apos;s meant to get too
              hard eventually: the point where it does is your level.
            </p>
            <p style={{ marginTop: 10 }}>
              Answer in {activePack().name} as best you can, then tap Echo. If you don&apos;t know, stay quiet
              and the next question gets easier.
            </p>
          </div>
          <button className="primary" onClick={begin}>
            Start
          </button>
        </>
      )}

      {stage === "talking" && (
        <div className="convo">
          <div className="turns" ref={scrollRef}>
            {loop.turns.map((t, i) => (
              <div key={i} className={`turn ${t.role}`}>
                {t.text === SILENCE ? "…" : t.text}
              </div>
            ))}
            {loop.interim && <div className="turn learner interim">{loop.interim}</div>}
          </div>

          <div className="mic-dock">
            <button
              className="mic"
              onClick={loop.phase === "listening" ? loop.finishTurn : loop.phase === "paused" ? loop.resume : undefined}
              disabled={loop.phase !== "listening" && loop.phase !== "paused"}
              aria-label={loop.phase === "listening" ? "I'm done talking" : "Echo"}
            >
              <Echo mood={mood} />
            </button>
            <div className={loop.phase === "listening" ? "status you" : loop.phase === "tutor" ? "status tutor" : "status"} aria-live="polite">
              {loop.phase === "listening"
                ? "Your turn. Say what you can, then tap Echo."
                : loop.phase === "tutor"
                  ? "Listen…"
                  : loop.phase === "paused"
                    ? "Paused. Tap Echo to keep going."
                    : "Thinking…"}
            </div>
            <button className="ghost" onClick={score} disabled={said === 0}>
              Stop and score me now
            </button>
          </div>
        </div>
      )}

      {stage === "scoring" && (
        <div className="card">
          <h2>Working out where you are…</h2>
          <p>Reading back over what you said.</p>
        </div>
      )}

      {stage === "done" && result && (
        <>
          <div className="card">
            <h2 style={{ fontSize: 28, color: "var(--accent)" }}>{result.cefr}</h2>
            <p style={{ color: "var(--text)", fontSize: 15 }}>{result.summary}</p>
            {result.confidence === "low" && (
              <p style={{ marginTop: 10, color: "var(--warn)" }}>
                Low confidence: you didn&apos;t say much, so this is a rough guess. It&apos;ll
                correct itself as you have real conversations.
              </p>
            )}
          </div>

          <div className="card">
            <h2>Where you ran out of road</h2>
            <p>{result.ceiling}</p>
          </div>

          <div className="card">
            <h2>Start with</h2>
            <p>{result.startWith}</p>
          </div>

          <Link href="/session/conversation">
            <button className="primary">Start talking</button>
          </Link>
        </>
      )}
    </>
  );
}
