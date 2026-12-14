"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { activePack } from "@/lib/store";
import { getSpeech, waitForVoices } from "@/lib/speech";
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
 * Bundled lines play from recordings; anything else (Talk, cards from your own
 * sessions) needs the phone's text-to-speech voice. Say so when there is none.
 */
export function VoiceCheck() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    void waitForVoices(3000).then(() =>
      // Still no voices at all after waiting means the device has none, not "loading".
      setMissing(speechSynthesis.getVoices().length === 0 || !getSpeech().hasVoiceFor(activePack().bcp47)),
    );
  }, []);
  if (!missing) return null;
  return (
    <div className="banner warn">
      Built-in lines play from recordings, but this phone has no {activePack().name} voice, so lines from your
      own Talk sessions will be silent. <Link href="/settings">Sound check</Link>
    </div>
  );
}

/** "Go back to the previous item and redo it", shared by every lesson-style screen. */
export function BackButton({ onClick, label = "Back", disabled }: { onClick: () => void; label?: string; disabled?: boolean }) {
  return (
    <button className="quiet" style={{ width: "100%", marginTop: 8 }} onClick={onClick} disabled={disabled}>
      ← {label}
    </button>
  );
}
