"use client";

import { activePack } from "@/lib/store";
import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { getSpeech, waitForVoices } from "@/lib/speech";
import { useVoiceLoop, type ScenarioFraming } from "@/lib/useVoiceLoop";
import Echo, { type Mood } from "@/app/Echo";
import { Close } from "@/app/icons";
import { VoiceCheck } from "@/app/Lesson";

/** BCP-47 tag of the active language, read at call time (the DB loads after import). */
const lang = () => activePack().bcp47;

export default function ConversationPage() {
  const loop = useVoiceLoop({ lang: lang(), silenceTimeoutMs: 2500 });
  const [scenario, setScenario] = useState<ScenarioFraming | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const sessionIdRef = useRef<number | null>(null);
  const startedAtRef = useRef(Date.now());
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    // The page itself scrolls once the conversation is longer than the screen.
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
  }, [loop.turns, loop.interim]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const speech = getSpeech();
      if (!speech.canListen || !speech.canSpeak) {
        setBootError(
          "This browser can't do speech. Use Chrome, Edge, or Safari 14.5+, and make sure the page " +
            "is on localhost or HTTPS.",
        );
        setBooting(false);
        return;
      }

      await waitForVoices();

      try {
        const res = await apiFetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "conversation" }),
        });
        const data = (await res.json()) as {
          sessionId: number;
          scenario: (ScenarioFraming & { slug: string }) | null;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Could not start a session.");
        if (cancelled) return;

        sessionIdRef.current = data.sessionId;
        setSessionId(data.sessionId);
        setScenario(data.scenario);
        startedAtRef.current = Date.now();
        setBooting(false);

        await loop.start({ sessionId: data.sessionId, scenario: data.scenario, opening: true });
      } catch (err) {
        if (cancelled) return;
        setBootError(err instanceof Error ? err.message : "Could not start.");
        setBooting(false);
      }
    })();

    return () => {
      cancelled = true;
      loop.stop();
    };
    // Boot once. Re-running would start a second conversation on top of the first.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = useCallback(async () => {
    loop.stop();
    const id = sessionIdRef.current;
    if (id) {
      await apiFetch("/api/session", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: id,
          durationS: (Date.now() - startedAtRef.current) / 1000,
          speakingS: loop.speakingMs / 1000,
        }),
      }).catch(() => {});
      window.location.href = `/review/${id}`;
    } else {
      window.location.href = "/";
    }
  }, [loop]);

  const error = bootError ?? loop.error;
  const phase = booting ? "boot" : loop.phase;

  const mood: Mood =
    phase === "listening"
      ? loop.interim
        ? "hearing"
        : "listening"
      : phase === "tutor"
        ? "speaking"
        : phase === "thinking"
          ? "thinking"
          : phase === "error" || error
            ? "sad"
            : "idle";
  const statusClass = phase === "listening" ? "status you" : phase === "tutor" ? "status tutor" : "status";

  return (
    <>
      <div className="lessonbar">
        <Link href="/" className="close" aria-label="Leave the conversation">
          <Close />
        </Link>
        <strong style={{ flex: 1 }}>Talk · {activePack().name}</strong>
        <span className="count">{Math.round(loop.speakingMs / 1000)}s spoken</span>
      </div>

      {error && <div className="banner error">{error}</div>}
      <VoiceCheck />

      {scenario && (
        <div className="goal" style={{ marginBottom: 14 }}>
          <strong>{scenario.title}</strong>
          {scenario.goal}
        </div>
      )}

      <div className="convo">
        <div className="turns" ref={scrollRef}>
          {loop.turns.map((t, i) => (
            <motion.div
              key={i}
              className={`turn ${t.role}`}
              initial={{ opacity: 0, y: 14, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 380, damping: 26 }}
              style={{ transformOrigin: t.role === "tutor" ? "bottom left" : "bottom right" }}
            >
              {t.text}
            </motion.div>
          ))}
          {loop.interim && <div className="turn learner interim">{loop.interim}</div>}
        </div>

        <div className="mic-dock">
          <button
            className="mic"
            onClick={phase === "listening" ? loop.finishTurn : phase === "tutor" ? loop.stop : loop.resume}
            disabled={phase === "boot" || phase === "thinking"}
            aria-label={phase === "listening" ? "I'm done talking" : phase === "tutor" ? "Pause" : "Resume conversation"}
          >
            {/* a soft halo in the voice's colour: breathing while it listens, steady while it talks */}
            <AnimatePresence>
              {(phase === "listening" || phase === "tutor") && (
                <motion.span
                  key={phase}
                  className={`halo ${phase}`}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={
                    phase === "listening"
                      ? { opacity: [0.35, 0.8, 0.35], scale: loop.interim ? [1.02, 1.16, 1.02] : [0.96, 1.06, 0.96] }
                      : { opacity: 0.45, scale: [1, 1.04, 1] }
                  }
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ repeat: Infinity, duration: loop.interim ? 0.9 : 1.8, ease: "easeInOut" }}
                />
              )}
            </AnimatePresence>
            <Echo mood={mood} />
          </button>

          <div className={statusClass} aria-live="polite">{statusText(phase)}</div>

          <div className="row" style={{ width: "100%", marginTop: 4 }}>
            <button className="ghost" onClick={loop.stop} disabled={phase === "boot" || phase === "paused"}>
              Pause
            </button>
            <div className="spacer" />
            <button className="ghost" onClick={finish} disabled={loop.turns.length === 0}>
              End &amp; review
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function statusText(phase: string): string {
  switch (phase) {
    case "boot":
      return "Starting…";
    case "tutor":
      return "Echo is talking. Listen…";
    case "listening":
      return "Your turn. Talk, then tap Echo when you're done.";
    case "thinking":
      return "Thinking…";
    case "paused":
      return "Paused. Tap Echo to keep going.";
    default:
      return "";
  }
}
