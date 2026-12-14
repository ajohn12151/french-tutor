"use client";

import Link from "next/link";
import { getProfile } from "@/lib/store";
import { getPack } from "@/lib/languages";
import { talkGate } from "@/lib/gate";
import { db } from "@/lib/db";
import { useState } from "react";
import { unlockDemo } from "@/lib/store";
import { getApiKey } from "@/lib/anthropic";
import { minimalPairs } from "@/lib/pairs";
import LanguagePicker from "./LanguagePicker";

const BACKUP_KEY = "tutor.lastExport";
const BACKUP_EVERY_DAYS = 14;

export default function Home() {
  const [, rerender] = useState(0);
  const profile = getProfile();
  const pack = getPack(profile.lang);

  const stats = db()
    .prepare(
      `SELECT COALESCE(SUM(speaking_s), 0) AS speaking_s,
              COUNT(*)                     AS sessions
         FROM sessions
        WHERE lang = ? AND ended_at IS NOT NULL`,
    )
    .get(profile.lang) as { speaking_s: number; sessions: number };

  const dueCount = (
    db()
      .prepare(
        `SELECT COUNT(*) AS n FROM cards
          WHERE lang = ? AND suspended = 0 AND due <= datetime('now')`,
      )
      .get(profile.lang) as { n: number }
  ).n;

  const hasConversations = (
    db()
      .prepare(
        `SELECT COUNT(*) AS n FROM sessions
          WHERE lang = ? AND mode IN ('conversation','placement') AND transcript != '[]'`,
      )
      .get(profile.lang) as { n: number }
  ).n;

  const spokenHours = stats.speaking_s / 3600;
  const [lo, hi] = pack.hoursToConversational;
  const gate = talkGate(profile.lang);
  const pair = minimalPairs(pack)[0];

  // Progress lives only in this browser, so nudge toward an export now and then.
  const lastExport = Number(localStorage.getItem(BACKUP_KEY) ?? 0);
  const backupDue =
    stats.sessions + dueCount > 0 &&
    Date.now() - lastExport > BACKUP_EVERY_DAYS * 86_400_000;

  return (
    <>
      <div className="masthead">
        <h1>
          <LanguagePicker onChange={() => rerender((n) => n + 1)} />
        </h1>
        <div className="row" style={{ gap: 14 }}>
          <Link href="/progress" className="level">
            {profile.cefr_level} · {spokenHours.toFixed(1)}h
          </Link>
          <Link href="/settings" className="level">
            Settings
          </Link>
        </div>
      </div>

      {!getApiKey() && (
        <div className="banner warn">
          You&apos;re looking around without a Claude API key. Anything that
          talks to the tutor needs one:{" "}
          <Link href="/settings">add it in Settings</Link>.
        </div>
      )}

      {backupDue && (
        <div className="banner warn">
          Your progress is saved only in this browser.{" "}
          <Link href="/settings">Export a backup</Link>{" "}
          {lastExport
            ? "(last one was over two weeks ago)"
            : "so it can\u2019t be lost"}
          .
        </div>
      )}

      {!profile.placed_at && (
        <>
          <div className="banner warn">
            You haven&apos;t been placed yet. Placement measures what you
            already understand. Take it even if you&apos;re starting from zero:
            it&apos;s also what can unlock Talk early.
          </div>
          <Link href="/session/placement" style={{ display: "block" }}>
            <button className="primary" style={{ marginBottom: 18 }}>
              Take the placement
            </button>
          </Link>
        </>
      )}

      {gate.unlocked ? (
        <Link href="/session/conversation" style={{ display: "block" }}>
          <button className="primary" style={{ marginBottom: 18 }}>
            Start talking
          </button>
        </Link>
      ) : (
        <div className="card" style={{ marginBottom: 18 }}>
          <Link href="/session/immersion">
            <h2>Talk is locked</h2>
            <p>
              Core vocab {gate.coreMastered}/{gate.coreTotal} mastered ·{" "}
              {(gate.immersionMinutes / 60).toFixed(1)}h immersion logged.
              Comprehension comes first: build the deck and log hours in
              Immersion.
            </p>
          </Link>
          <button
            className="ghost"
            style={{ marginTop: 12, minHeight: 40, padding: "0 14px" }}
            onClick={() => {
              unlockDemo();
              rerender((n) => n + 1);
            }}
          >
            Unlock Talk for a demo
          </button>
        </div>
      )}

      <nav className="modes" aria-label="Practice">
        <Link href="/session/immersion">
          <div className="card">
            <h2>Immersion</h2>
            <p>Log watched/listened hours and build the frequency-core deck.</p>
          </div>
        </Link>

        <Link href="/session/review">
          <div className="card">
            <h2 style={dueCount > 0 ? { color: "var(--learner)" } : undefined}>
              Review{dueCount > 0 ? ` · ${dueCount} due` : ""}
            </h2>
            <p>
              {dueCount > 0
                ? "Say them out loud. Recognition isn't recall."
                : "Cards land here after a conversation gets analysed."}
            </p>
          </div>
        </Link>

        <Link href="/session/drill/shadow">
          <div className="card">
            <h2>Shadow</h2>
            <p>
              {hasConversations > 0
                ? "Speak along with sentences from your own conversations. Trains rhythm and intonation."
                : "Unlocks after your first conversation."}
            </p>
          </div>
        </Link>

        <Link href="/session/drill/decode">
          <div className="card">
            <h2>Decode</h2>
            <p>
              {hasConversations > 0
                ? "The same sentences at real native speed, the way people actually say them."
                : "Unlocks after your first conversation."}
            </p>
          </div>
        </Link>

        <Link href="/session/pairs">
          <div className="card">
            <h2>Sound pairs</h2>
            <p>
              {pair ? `${pair.a.word} or ${pair.b.word}? ` : ""}Hear the
              difference, then say it. No API key needed.
            </p>
          </div>
        </Link>

        <Link href="/progress">
          <div className="card">
            <h2>Progress</h2>
            <p>
              {stats.sessions === 0
                ? `No sessions yet. Conversational ${pack.name} takes roughly ${lo}–${hi} hours of practice.`
                : `${spokenHours.toFixed(1)} hours of actual speaking across ${stats.sessions} ${
                    stats.sessions === 1 ? "session" : "sessions"
                  }.`}
            </p>
          </div>
        </Link>
      </nav>
    </>
  );
}
