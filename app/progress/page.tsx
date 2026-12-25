"use client";

import Link from "next/link";
import { getProfile } from "@/lib/store";
import { getPack } from "@/lib/languages";
import { SKILL_NAMES } from "@/lib/languages/types";
import { coverage } from "@/lib/frequency";
import { db } from "@/lib/db";
import { costUsd as priceUsage, getModel } from "@/lib/anthropic";
import { Close } from "../icons";
import { Meters, Ring, SpeakingBars, type Day } from "./charts";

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

  // Priced at the conversation model's rates; tokens aren't stored per model,
  // so feedback calls on a pricier model are undercounted.
  const costUsd = priceUsage(
    {
      input_tokens: totals.input_tokens,
      output_tokens: totals.output_tokens,
      cache_read_input_tokens: totals.cache_read,
      cache_creation_input_tokens: totals.cache_write,
    },
    getModel("chat"),
  );
  const cacheTotal = totals.cache_read + totals.cache_write;
  const cacheHitRate = cacheTotal > 0 ? totals.cache_read / cacheTotal : 0;

  // Minutes spoken per local day, last 14 days (started_at is stored in UTC).
  const perDay = db()
    .prepare(
      `SELECT date(started_at, 'localtime') AS d, SUM(speaking_s) AS s
         FROM sessions
        WHERE lang = ? AND started_at >= datetime('now', '-15 days')
        GROUP BY d`,
    )
    .all(profile.lang) as { d: string; s: number }[];
  const byDay = new Map(perDay.map((r) => [r.d, r.s / 60]));
  const days: Day[] = Array.from({ length: 14 }, (_, k) => {
    const t = new Date();
    t.setDate(t.getDate() - (13 - k));
    const date = localIso(t);
    return { date, label: t.toLocaleDateString(undefined, { weekday: "narrow" }), minutes: byDay.get(date) ?? 0 };
  });
  const weekMin = days.slice(7).reduce((a, d) => a + d.minutes, 0);
  const lastWeekMin = days.slice(0, 7).reduce((a, d) => a + d.minutes, 0);
  let streak = 0;
  for (let k = days.length - 1; k >= 0; k--) {
    if (days[k].minutes > 0) streak++;
    else if (k === days.length - 1) continue; // today isn't over yet
    else break;
  }

  const reviewStats = db()
    .prepare(
      `SELECT COUNT(*) AS n, SUM(CASE WHEN r.rating >= 3 THEN 1 ELSE 0 END) AS good
         FROM reviews r JOIN cards c ON c.id = r.card_id
        WHERE c.lang = ? AND r.reviewed_at >= datetime('now', '-30 days')`,
    )
    .get(profile.lang) as { n: number; good: number | null };
  const accuracy = reviewStats.n ? Math.round(((reviewStats.good ?? 0) / reviewStats.n) * 100) : null;

  return (
    <>
      <div className="lessonbar">
        <Link href="/" className="close" aria-label="Back home">
          <Close />
        </Link>
        <strong style={{ flex: 1 }}>Progress · {pack.name}</strong>
        <span className="pill">{profile.cefr_level}</span>
      </div>

      <section className="hero-stat">
        <Ring pct={pct}>
          <strong>{spokenHours < 10 ? spokenHours.toFixed(1) : Math.round(spokenHours)}</strong>
          <span>hours spoken</span>
        </Ring>
        <div>
          <h1>{headline(spokenHours, weekMin, lastWeekMin)}</h1>
          <p>
            Most people can hold a real conversation after {lo} to {hi} hours of speaking. Only time your voice
            was heard counts.
          </p>
          <div className="chips">
            <span className="chip">{streak} day streak</span>
            <span className="chip">{Math.round(weekMin)} min this week</span>
            <span className="chip">
              {totals.sessions} session{totals.sessions === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      </section>

      <div className="card">
        <h2>Speaking, last two weeks</h2>
        <SpeakingBars days={days} />
      </div>

      <div className="card">
        <h2>Skills</h2>
        <Meters
          rows={SKILL_NAMES.map((name) => ({
            label: name[0].toUpperCase() + name.slice(1),
            value: profile.skill_scores[name],
          }))}
        />
        {!profile.placed_at && (
          <p style={{ marginTop: 12 }}>
            These are guesses until you <Link href="/session/placement">find your level</Link>.
          </p>
        )}
      </div>

      <div className="stat-grid">
        <div className="card stat">
          <h2>Words you&apos;ve said</h2>
          <strong className="big">{vocab.known}</strong>
          <p>
            of the {vocab.total || 1000} most common, about {(vocab.estimatedCoverage * 100).toFixed(0)}% of everyday
            speech
          </p>
        </div>
        <div className="card stat">
          <h2>Review accuracy</h2>
          <strong className="big">{accuracy === null ? "None yet" : `${accuracy}%`}</strong>
          <p>
            {accuracy === null
              ? "Said right on the first try, last 30 days"
              : `of ${reviewStats.n} answers right on the first try, last 30 days`}
          </p>
        </div>
      </div>

      {vocab.nextUp.length > 0 && (
        <div className="card">
          <h2>Words to try next</h2>
          <div className="words">
            {vocab.nextUp.slice(0, 10).map((w) => (
              <span key={w} lang={pack.bcp47}>
                {w}
              </span>
            ))}
          </div>
        </div>
      )}

      {troubleCounts.length > 0 && (
        <div className="card">
          <h2>What keeps tripping you up</h2>
          <Meters
            max={troubleCounts[0].n}
            unit="×"
            rows={troubleCounts.map((t) => {
              const spot = pack.troubleSpots.find((s) => s.id === t.id);
              return { label: spot?.label ?? t.id, value: t.n, note: spot?.description };
            })}
          />
        </div>
      )}

      <div className="stat-grid">
        <Link href="/session/review" className="card stat link-card">
          <h2>Review queue</h2>
          <strong className="big">{cardStats.due ?? 0}</strong>
          <p>
            due now, of {cardStats.total} card{cardStats.total === 1 ? "" : "s"}
          </p>
        </Link>
        <div className="card stat">
          <h2>API cost</h2>
          <strong className="big">${costUsd.toFixed(2)}</strong>
          <p>
            all time
            {totals.sessions > 0 && `, about $${(costUsd / totals.sessions).toFixed(3)} a session`}
            {cacheTotal > 0 && `. ${(cacheHitRate * 100).toFixed(0)}% from cache`}
          </p>
        </div>
      </div>
    </>
  );
}

function localIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function headline(hours: number, week: number, lastWeek: number): string {
  if (hours === 0) return "Your first conversation starts the count";
  if (week === 0) return "Nothing spoken this week yet";
  if (lastWeek === 0) return "Your first week of speaking";
  if (week > lastWeek) return `Up ${Math.round(week - lastWeek)} minutes on last week`;
  return week === lastWeek ? "Keeping pace with last week" : `${Math.round(lastWeek - week)} minutes behind last week`;
}
