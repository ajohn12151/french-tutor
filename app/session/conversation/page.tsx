"use client";

import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSpeech, waitForVoices } from "@/lib/speech";
import { useVoiceLoop, type ScenarioFraming } from "@/lib/useVoiceLoop";

const LANG = "fr-FR";

export default function ConversationPage() {
  const loop = useVoiceLoop({ lang: LANG, silenceTimeoutMs: 2000 });
  const [scenario, setScenario] = useState<ScenarioFraming | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const sessionIdRef = useRef<number | null>(null);
  const startedAtRef = useRef(Date.now());
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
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

  const micClass =
    phase === "listening"
      ? "mic listening"
      : phase === "tutor"
        ? "mic speaking"
        : phase === "thinking"
          ? "mic thinking"
          : "mic";

  return (
    <>
      <div className="masthead">
        <h1>
          <Link href="/" style={{ color: "var(--text)" }}>
            ← French
          </Link>
        </h1>
        <span className="level">
          {Math.round(loop.speakingMs / 1000)}s spoken{sessionId ? ` · #${sessionId}` : ""}
        </span>
      </div>

      {error && <div className="banner error">{error}</div>}

      {scenario && (
        <div className="goal" style={{ marginBottom: 14 }}>
          <strong>{scenario.title}</strong>
          {scenario.goal}
        </div>
      )}

      <div className="convo">
        <div className="turns" ref={scrollRef}>
          {loop.turns.map((t, i) => (
            <div key={i} className={`turn ${t.role}`}>
              {t.text}
            </div>
          ))}
          {loop.interim && <div className="turn learner interim">{loop.interim}</div>}
        </div>

        <div className="mic-dock">
          <button
            className={micClass}
            onClick={phase === "listening" || phase === "tutor" ? loop.stop : loop.resume}
            disabled={phase === "boot" || phase === "thinking"}
            aria-label={phase === "listening" ? "Stop listening" : "Resume conversation"}
          >
            {phase === "listening"
              ? "◉"
              : phase === "tutor"
                ? "🔊"
                : phase === "thinking"
                  ? "…"
                  : "▶"}
          </button>

          <div className="status">{statusText(phase)}</div>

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
      return "Listen…";
    case "listening":
      return "Your turn — just talk";
    case "thinking":
      return "Thinking…";
    case "paused":
      return "Paused. Tap play to keep going.";
    default:
      return "";
  }
}
