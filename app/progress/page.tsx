"use client";

import Link from "next/link";
import { getProfile } from "@/lib/store";
import { getPack } from "@/lib/languages";
import { SKILL_NAMES } from "@/lib/languages/types";
import { coverage } from "@/lib/frequency";
import { db } from "@/lib/db";
import { costUsd as priceUsage, getModel } from "@/lib/anthropic";



export default function Progress() {
  const profile = getProfile();
  const pack = getPack(profile.lang);

  const totals = db()
    .prepare(
      `SELECT COALESCE(SUM(speaking_s),0)        AS speaking_s,
              COALESCE(SUM(duration_s),0)        AS duration_s,
              COUNT(*)                           AS sessions,
              COALESCE(SUM(input_tokens),0)      AS input_tokens,
              COALESCE(SUM(output_tokens),0)     AS output_tokens,
              COALESCE(SUM(cache_read_tokens),0) AS cache_read,
              COALESCE(SUM(cache_write_tokens),0) AS cache_write
         FROM sessions WHERE lang = ?`,
    )
    .get(profile.lang) as Record<string, number>;

  const cardStats = db()
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN due <= datetime('now') THEN 1 ELSE 0 END) AS due
         FROM cards WHERE lang = ? AND suspended = 0`,
    )
    .get(profile.lang) as { total: number; due: number | null };

  const troubleCounts = db()
    .prepare(
      `SELECT trouble_spot AS id, COUNT(*) AS n
         FROM errors
        WHERE trouble_spot IS NOT NULL AND trouble_spot != ''
        GROUP BY trouble_spot
        ORDER BY n DESC
        LIMIT 6`,
    )
    .all() as { id: string; n: number }[];

  const vocab = coverage(pack, 1000);

  const spokenHours = totals.speaking_s / 3600;
  const [lo, hi] = pack.hoursToConversational;
  const pct = Math.min(100, (spokenHours / hi) * 100);

  const costUsd =
    // ponytail: priced at the conversation model's rates; tokens aren't stored per model,
    // so feedback calls on a pricier model are undercounted. Store model per call if it matters.
    priceUsage({
      input_tokens: totals.input_tokens,
      output_tokens: totals.output_tokens,
      cache_read_input_tokens: totals.cache_read,
      cache_creation_input_tokens: totals.cache_write,
    }, getModel("chat"));

  const cacheTotal = totals.cache_read + totals.cache_write;
  const cacheHitRate = cacheTotal > 0 ? totals.cache_read / cacheTotal : 0;

  return (
    <>
      <div className="masthead">
        <h1>
          <Link href="/" style={{ color: "var(--text)" }}>
            ← Progress
          </Link>
        </h1>
        <span className="level">{profile.cefr_level}</span>
      </div>

      <div className="card">
        <h2>Hours actually speaking</h2>
        <p style={{ color: "var(--text)", fontSize: 30, margin: "6px 0" }}>
          {spokenHours.toFixed(1)}
          <span style={{ fontSize: 15, color: "var(--muted)" }}> / {lo}–{hi}</span>
        </p>
        <div
          style={{
            height: 8,
            background: "var(--surface-2)",
            borderRadius: 4,
            overflow: "hidden",
            margin: "10px 0",
          }}
        >
          <div style={{ width: `${pct}%`, height: "100%", background: "var(--accent)" }} />
        </div>
        <p>
          This counts only time your voice was detected — not time the app was open. It&apos;s the
          number that predicts whether you&apos;ll get there.
        </p>
        <p style={{ marginTop: 8, fontSize: 13 }}>
          {totals.sessions} session{totals.sessions === 1 ? "" : "s"} ·{" "}
          {(totals.duration_s / 3600).toFixed(1)}h total elapsed
        </p>
      </div>

      <div className="card">
        <h2>Skills</h2>
        {SKILL_NAMES.map((name) => {
          const v = profile.skill_scores[name];
          return (
            <div key={name} style={{ margin: "10px 0" }}>
              <div className="row" style={{ marginBottom: 4 }}>
                <span style={{ fontSize: 14, textTransform: "capitalize" }}>{name}</span>
                <div className="spacer" />
                <span className="meta">{v}</span>
              </div>
              <div
                style={{ height: 6, background: "var(--surface-2)", borderRadius: 3, overflow: "hidden" }}
              >
                <div
                  style={{
                    width: `${v}%`,
                    height: "100%",
                    background: v >= 60 ? "var(--learner)" : v >= 30 ? "var(--warn)" : "var(--danger)",
                  }}
                />
              </div>
            </div>
          );
        })}
        {!profile.placed_at && (
          <p style={{ marginTop: 10 }}>
            These are guesses until you <Link href="/session/placement">take the placement</Link>.
          </p>
        )}
      </div>

      <div className="card">
        <h2>Vocabulary you&apos;ve actually used</h2>
        {vocab.total === 0 ? (
          <p>
            Frequency list not loaded. Run <code>npm run fetch-frequency</code>.
          </p>
        ) : (
          <>
            <p style={{ color: "var(--text)", fontSize: 22, margin: "4px 0" }}>
              {vocab.known}
              <span style={{ fontSize: 14, color: "var(--muted)" }}> / {vocab.total} most common</span>
            </p>
            <p>
              Those cover roughly {(vocab.estimatedCoverage * 100).toFixed(0)}% of the words in
              ordinary conversation. Counted from words you <em>produced</em>, not words you heard.
            </p>
            {vocab.nextUp.length > 0 && (
              <p style={{ marginTop: 10, color: "var(--learner)" }}>
                Next up: {vocab.nextUp.slice(0, 8).join(", ")}
              </p>
            )}
          </>
        )}
      </div>

      {troubleCounts.length > 0 && (
        <div className="card">
          <h2>What keeps tripping you up</h2>
          {troubleCounts.map((t) => {
            const spot = pack.troubleSpots.find((s) => s.id === t.id);
            return (
              <p key={t.id} style={{ margin: "8px 0" }}>
                <span style={{ color: "var(--warn)" }}>{spot?.label ?? t.id}</span> — {t.n}×
                {spot && <span style={{ display: "block", fontSize: 13 }}>{spot.description}</span>}
              </p>
            );
          })}
        </div>
      )}

      <div className="card">
        <h2>Review queue</h2>
        <p>
          {cardStats.total} card{cardStats.total === 1 ? "" : "s"}, {cardStats.due ?? 0} due now.
        </p>
      </div>

      <div className="card">
        <h2>API cost</h2>
        <p style={{ color: "var(--text)", fontSize: 22, margin: "4px 0" }}>
          ${costUsd.toFixed(2)}
        </p>
        <p>
          All time, at list prices. {(totals.input_tokens + totals.cache_read + totals.cache_write).toLocaleString()} in
          / {totals.output_tokens.toLocaleString()} out.
        </p>
        {cacheTotal > 0 && (
          <p style={{ marginTop: 8, fontSize: 13 }}>
            Prompt cache hit rate {(cacheHitRate * 100).toFixed(0)}%. Cached tokens bill at a tenth
            of the normal rate — if this drops near zero, something is changing the tutor&apos;s
            system prompt between turns.
          </p>
        )}
      </div>
    </>
  );
}
