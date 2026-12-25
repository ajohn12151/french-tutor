"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { activePack } from "@/lib/store";
import { onVoiceState, preloadVoice, voiceMB, voiceState } from "@/lib/speech/piper";
import { Close } from "./icons";

/** Shared chrome for lesson-style screens (sound pairs, core words). */

export function Bar({ progress, count, children }: { progress: number; count?: string; children: React.ReactNode }) {
  return (
    <>
      <div className="lessonbar">
        <Link href="/" className="close" aria-label="Leave the lesson">
          <Close />
        </Link>
        <div className="meter" role="progressbar" aria-label="Round progress" aria-valuenow={Math.round(progress * 100)}>
          <i style={{ width: `${Math.max(progress * 100, 3)}%`, "--fill": "var(--mint)" } as React.CSSProperties} />
        </div>
        {count && <span className="count">{count}</span>}
      </div>
      {children}
    </>
  );
}

const CONFETTI_COLORS = ["var(--sun)", "var(--mint)", "var(--tangerine)", "var(--violet)", "var(--coral)"];

export function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: `${Math.random() * 100}%`,
        background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        "--d": `${Math.random() * 0.6}s`,
        "--t": `${1.8 + Math.random() * 1.4}s`,
        "--dx": `${(Math.random() - 0.5) * 120}px`,
        "--r": `${360 + Math.random() * 720}deg`,
      })),
    [],
  );
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((style, i) => (
        <i key={i} style={style as React.CSSProperties} />
      ))}
    </div>
  );
}

/**
 * Lines nobody recorded in advance (Talk, placement, drills, cards from your
 * own sessions) are spoken by Echo's voice, generated on the phone. It
 * downloads once; until then, say so instead of staying silent.
 */
export function VoiceCheck() {
  const lang = activePack().bcp47;
  const [state, setState] = useState(() => voiceState(lang));
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    preloadVoice(lang);
    setState(voiceState(lang));
    return onVoiceState(() => setState(voiceState(lang)));
  }, [lang]);
  useEffect(() => {
    const on = (e: Event) => setProblem((e as CustomEvent<string>).detail);
    const clear = () => setProblem(null);
    window.addEventListener("tutor-voice-problem", on);
    document.addEventListener("click", clear, true);
    return () => {
      window.removeEventListener("tutor-voice-problem", on);
      document.removeEventListener("click", clear, true);
    };
  }, []);
  if (problem) {
    return (
      <div className="banner warn" role="alert">
        {problem}
      </div>
    );
  }
  if (state.status === "loading" && state.pct < 100) {
    return (
      <div className="banner info voice-progress" role="status">
        <span>
          Getting Echo&apos;s voice ready ({voiceMB(lang)} MB, once): {state.pct}%
        </span>
        <span className="bar" aria-hidden>
          <span style={{ width: `${state.pct}%` }} />
        </span>
      </div>
    );
  }
  if (state.status === "failed") {
    return (
      <div className="banner warn">
        Echo&apos;s voice didn&apos;t download ({state.error}). Check your connection,{" "}
        <button className="link" onClick={() => preloadVoice(lang)}>
          then try again
        </button>
        .
      </div>
    );
  }
  return null;
}

/** "Go back to the previous item and redo it", shared by every lesson-style screen. */
export function BackButton({ onClick, label = "Back", disabled }: { onClick: () => void; label?: string; disabled?: boolean }) {
  return (
    <button className="quiet" style={{ width: "100%", marginTop: 8 }} onClick={onClick} disabled={disabled}>
      ← {label}
    </button>
  );
}
