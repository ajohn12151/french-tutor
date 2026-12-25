"use client";

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

/**
 * Charts for Progress. One series each, so one hue each and no legend:
 * mint = your speaking, violet = skills. Values and labels stay cream/haze.
 * Bars: 4px rounded top, anchored to the baseline, 2px gap between them.
 */

export interface Day {
  date: string; // YYYY-MM-DD, local
  label: string; // "M", "T"...
  minutes: number;
}

export function SpeakingBars({ days }: { days: Day[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 150;
  const axis = 22;
  const top = 18;
  const max = Math.max(10, ...days.map((d) => d.minutes));
  const nice = Math.ceil(max / 5) * 5;
  const slot = w / days.length;
  const bar = Math.max(6, slot - 6);
  const y = (m: number) => top + (H - top) * (1 - m / nice);
  const today = days.length - 1;
  const shown = hover ?? null;

  return (
    <div className="chart" ref={wrap}>
      <svg width={w} height={H + axis} role="img" aria-label="Minutes spoken per day, last two weeks">
        {[0.5, 1].map((f) => (
          <line key={f} x1={0} x2={w} y1={y(nice * f)} y2={y(nice * f)} className="grid" />
        ))}
        <line x1={0} x2={w} y1={H} y2={H} className="base" />
        {days.map((d, i) => {
          const h = H - y(d.minutes);
          const x = i * slot + (slot - bar) / 2;
          return (
            <g key={d.date}>
              {d.minutes > 0 && (
                <motion.path
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: i * 0.03, type: "spring", stiffness: 260, damping: 24 }}
                  style={{ originY: 1, transformBox: "fill-box" }}
                  d={roundedTop(x, H - Math.max(h, 4), bar, Math.max(h, 4), 4)}
                  className={`bar${shown === i ? " on" : ""}`}
                />
              )}
              <text x={i * slot + slot / 2} y={H + 16} textAnchor="middle" className={`tick${i === today ? " today" : ""}`}>
                {d.label}
              </text>
              {/* hit area: the whole column, bigger than the bar */}
              <rect
                x={i * slot}
                y={0}
                width={slot}
                height={H + axis}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerDown={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              />
            </g>
          );
        })}
        {/* gridline values drawn last, haloed, so a tall bar never hides them */}
        {days.some((d) => d.minutes > 0) && [0.5, 1].map((f) => (
          <text key={f} x={2} y={y(nice * f) - 4} className="tick halo">
            {Math.round(nice * f)} min
          </text>
        ))}
      </svg>
      {days.every((d) => d.minutes === 0) && <p className="chart-empty">Talk today and your first bar shows up here.</p>}
      {shown !== null && (
        <div
          className="tip"
          style={{ left: Math.min(Math.max(shown * slot + slot / 2, 60), w - 60), top: y(days[shown].minutes) - 8 }}
        >
          <strong>{fmtMin(days[shown].minutes)}</strong>
          <span>{longDate(days[shown].date)}</span>
        </div>
      )}
      <details className="table-view">
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th>Day</th>
              <th>Spoken</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date}>
                <td>{longDate(d.date)}</td>
                <td>{fmtMin(d.minutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Horizontal meters, 0-100, one hue. */
export function Meters({ rows, max = 100, unit = "" }: { rows: { label: string; value: number; note?: string }[]; max?: number; unit?: string }) {
  return (
    <div className="meters">
      {rows.map((r, i) => (
        <div className="meter-row" key={r.label}>
          <div className="meter-head">
            <span>{r.label}</span>
            <strong>
              {r.value}
              {unit}
            </strong>
          </div>
          <div className="meter-track">
            <motion.div
              className="meter-fill"
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%` }}
              transition={{ delay: 0.1 + i * 0.05, type: "spring", stiffness: 180, damping: 26 }}
            />
          </div>
          {r.note && <p className="meter-note">{r.note}</p>}
        </div>
      ))}
    </div>
  );
}

/** The hero ring: share of the way to conversational. */
export function Ring({ pct, children }: { pct: number; children: React.ReactNode }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring">
      <svg viewBox="0 0 128 128" aria-hidden="true">
        <circle cx="64" cy="64" r={r} className="ring-track" />
        <motion.circle
          cx="64"
          cy="64"
          r={r}
          className="ring-fill"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - Math.max(pct, pct > 0 ? 1.5 : 0) / 100) }}
          transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
          transform="rotate(-90 64 64)"
        />
      </svg>
      <div className="ring-inner">{children}</div>
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export function fmtMin(m: number): string {
  if (m === 0) return "Not spoken";
  if (m < 1) return "Under a minute";
  return `${Math.round(m)} min`;
}

function longDate(iso: string): string {
  const [y, mo, d] = iso.split("-").map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
