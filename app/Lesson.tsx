"use client";

import Link from "next/link";
import { useMemo } from "react";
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
