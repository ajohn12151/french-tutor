"use client";

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

/**
 * The glowing trail that links the stops on the home path. It measures where
 * each stop's orb actually sits, so it follows the winding layout at any width.
 * The part up to the current stop is lit; the rest is a faint dotted line.
 */
export default function PathLine({ current }: { current: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [pts, setPts] = useState<{ x: number; y: number }[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const svg = ref.current;
    const nav = svg?.parentElement;
    if (!svg || !nav) return;
    const measure = () => {
      const box = nav.getBoundingClientRect();
      setSize({ w: box.width, h: box.height });
      setPts(
        [...nav.querySelectorAll<HTMLElement>(".node .disc")].map((d) => {
          const r = d.getBoundingClientRect();
          return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
        }),
      );
    };
    measure();
    // The stops spring into place on load: measure again once they've settled.
    const t = setTimeout(measure, 900);
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, []);

  if (pts.length < 2) return <svg ref={ref} className="pathline" aria-hidden="true" />;

  const curve = (list: { x: number; y: number }[]) =>
    list.reduce((d, p, i) => {
      if (i === 0) return `M${p.x},${p.y}`;
      const q = list[i - 1];
      const my = (q.y + p.y) / 2;
      return `${d} C${q.x},${my} ${p.x},${my} ${p.x},${p.y}`;
    }, "");
  const lit = pts.slice(0, Math.max(1, current) + 1);

  return (
    <svg ref={ref} className="pathline" width={size.w} height={size.h} aria-hidden="true">
      <defs>
        <linearGradient id="trail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffc93c" />
          <stop offset="1" stopColor="#ff8a3d" />
        </linearGradient>
      </defs>
      <path d={curve(pts)} className="trail-dim" />
      {current > 0 && (
        <motion.path
          d={curve(lit)}
          className="trail-lit"
          stroke="url(#trail)"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.2, ease: "easeOut", delay: 0.3 }}
        />
      )}
    </svg>
  );
}
