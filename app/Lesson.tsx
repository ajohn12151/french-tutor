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
      <VoiceCheck />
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
 * Playback uses the phone's own text-to-speech voices. If none is installed for
 * the language, "Play" is silent, so say so and how to fix it.
 */
export function VoiceCheck() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    void waitForVoices(3000).then(() =>
      // Still no voices at all after waiting means the device has none, not "loading".
      setMissing(speechSynthesis.getVoices().length === 0 || !getSpeech().hasVoiceFor(activePack().bcp47)),
    );
  }, []);
  if (!getSpeech().canSpeak) {
    return <div className="banner warn">This browser can&apos;t play speech. Try Chrome or Safari.</div>;
  }
  if (!missing) return null;
  return (
    <div className="banner warn">
      No {activePack().name} voice on this device, so playback may be silent. iPhone: Settings, Accessibility,
      Spoken Content, Voices. Android: Settings, Text-to-speech, install the {activePack().name} voice data.
      Also check the phone isn&apos;t on silent. <Link href="/settings">Run the sound check</Link>.
    </div>
  );
}
