"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { db } from "@/lib/db";
import { getPack } from "@/lib/languages";
import { talkGate } from "@/lib/gate";
import { getProfile } from "@/lib/store";
import { getApiKey } from "@/lib/anthropic";
import { minimalPairs } from "@/lib/pairs";
import { xpSummary } from "@/lib/xp";
import Echo from "./Echo";
import PathLine from "./PathLine";
import LanguagePicker from "./LanguagePicker";
import { Bolt, Book, Cards, Chat, Ear, Flame, Gear, Lock, Repeat, Check, Speaker, Target, Trophy, Wave } from "./icons";

const BACKUP_KEY = "tutor.lastExport";
const BACKUP_EVERY_DAYS = 14;

/** What Echo says on the home screen, in the language being learned, with a gloss. */
const HELLO: Record<string, [string, string]> = {
  fr: ["Salut ! On parle ?", "Hi! Shall we talk?"],
  es: ["¡Hola! ¿Platicamos?", "Hi! Shall we chat?"],
};

/** Horizontal offsets that make the path wind like a river. */
const WIND = [0, 54, 78, 54, 0, -54, -78, -54];
const MotionLink = motion.create(Link);

interface Step {
  href: string;
  name: string;
  sub: string;
  icon: React.ReactNode;
  color: "tangerine" | "mint" | "violet" | "sun";
  done?: boolean;
  locked?: boolean;
  badge?: number;
}

export default function Home() {
  const [, rerender] = useState(0);
  const refresh = () => rerender((n) => n + 1);
  const profile = getProfile();
  const pack = getPack(profile.lang);
  const xp = xpSummary(profile.lang);
  const gate = talkGate(profile.lang);

  const count = (sql: string) => (db().prepare(sql).get(profile.lang) as { n: number }).n;
  const dueCount = count(
    `SELECT COUNT(*) AS n FROM cards WHERE lang = ? AND suspended = 0 AND due <= datetime('now')`,
  );
  const conversations = count(
    `SELECT COUNT(*) AS n FROM sessions
      WHERE lang = ? AND mode IN ('conversation','placement') AND transcript != '[]'`,
  );
  const pairRounds = count(`SELECT COUNT(*) AS n FROM sessions WHERE lang = ? AND mode = 'pairs'`);
  const spokenS = count(
    `SELECT COALESCE(SUM(speaking_s), 0) AS n FROM sessions WHERE lang = ? AND ended_at IS NOT NULL`,
  );

  const pair = minimalPairs(pack)[0];
  const [hello, gloss] = HELLO[pack.code] ?? [`${pack.name}?`, "Shall we talk?"];
  const [, hoursHi] = pack.hoursToConversational;

  // Progress lives only in this browser, so nudge toward an export now and then.
  const lastExport = Number(localStorage.getItem(BACKUP_KEY) ?? 0);
  const backupDue = !!getApiKey() && xp.total > 0 && Date.now() - lastExport > BACKUP_EVERY_DAYS * 86_400_000;

  const hasKey = !!getApiKey();
  const steps: Step[] = [
    {
      href: "/session/placement",
      name: "Placement",
      sub: profile.placed_at ? `Placed at ${profile.cefr_level}` : hasKey ? "Find your level" : "Needs your API key",
      icon: <Target />,
      color: "sun",
      done: !!profile.placed_at,
      locked: !hasKey && !profile.placed_at,
    },
    {
      href: "/session/pairs",
      name: "Sound pairs",
      sub: pair ? `${pair.a.word} or ${pair.b.word}?` : "Train your ear",
      icon: <Ear />,
      color: "mint",
      done: pairRounds > 0,
    },
    {
      href: "/session/core",
      name: "Core words",
      sub: `${gate.coreMastered}/${gate.coreTotal} mastered`,
      icon: <Book />,
      color: "violet",
    },
    {
      href: "/session/immersion",
      name: "Immerse",
      sub: `${(gate.immersionMinutes / 60).toFixed(1)} of ${Math.round(gate.requiredImmersionMinutes / 60)}h logged`,
      icon: <Speaker />,
      color: "sun",
    },
    {
      href: "/session/conversation",
      name: "Talk",
      sub: hasKey ? "Real conversations" : "Needs your API key",
      icon: <Chat />,
      color: "tangerine",
      locked: !hasKey,
      done: conversations > 0,
    },
    {
      href: "/session/review",
      name: "Review",
      sub: dueCount ? `${dueCount} cards due` : "Your mistakes, out loud",
      icon: <Cards />,
      color: "mint",
      badge: dueCount || undefined,
    },
    {
      href: "/session/drill/shadow",
      name: "Shadow",
      sub: "Speak along",
      icon: <Repeat />,
      color: "violet",
    },
    {
      href: "/session/drill/decode",
      name: "Decode",
      sub: "Real-speed listening",
      icon: <Wave />,
      color: "tangerine",
    },
    {
      href: "/progress",
      name: "Progress",
      sub: `${(spokenS / 3600).toFixed(1)} of ~${hoursHi}h spoken`,
      icon: <Trophy />,
      color: "sun",
    },
  ];
  const current = steps.findIndex((s) => !s.done && !s.locked);

  const goalPct = Math.min(100, (xp.today / xp.goal) * 100);
  const todayKey = xp.week.at(-1)?.day;

  return (
    <>
      <header className="topbar">
        <LanguagePicker onChange={refresh} />
        <div className="spacer" />
        <span className={`pill streak${xp.streak ? "" : " cold"}`} aria-label={`${xp.streak}-day streak`}>
          <Flame /> {xp.streak}
        </span>
        <span className="pill xp" aria-label={`${xp.today} XP today`}>
          <Bolt /> {xp.today}
        </span>
        <Link href="/settings" className="icon-link" aria-label="Settings">
          <Gear />
        </Link>
      </header>

      {!getApiKey() && (
        <div className="banner warn">
          You&apos;re exploring without a Claude API key. Words, sound pairs, review and drills all work now; Talk and placement need one.{" "}
          <Link href="/settings">Add your key</Link>.
        </div>
      )}
      {backupDue && (
        <div className="banner warn">
          Your progress is saved only in this browser. <Link href="/settings">Export a backup</Link>.
        </div>
      )}

      <section className="stage">
        <motion.div
          className="stage-echo"
          animate={{ y: [0, -8, 0] }}
          transition={{ repeat: Infinity, duration: 3.2, ease: "easeInOut" }}
        >
          <Echo mood="idle" />
        </motion.div>
        <div className="bubble">
          <span className="said" lang={pack.bcp47}>
            {hello}
          </span>
          {gloss}
        </div>
        <div className="stage-cta">
          {!hasKey ? (
            <Link href="/session/core" style={{ display: "block" }}>
              <button className="primary">Learn today&apos;s words</button>
            </Link>
          ) : !profile.placed_at ? (
            <>
              <Link href="/session/placement" style={{ display: "block" }}>
                <button className="primary">Find my level</button>
              </Link>
              <Link href="/session/conversation" style={{ display: "block", marginTop: 2 }}>
                <button className="quiet">Or start talking now</button>
              </Link>
            </>
          ) : (
            <Link href="/session/conversation" style={{ display: "block" }}>
              <button className="primary">Start talking</button>
            </Link>
          )}
        </div>
      </section>

      <div className="goalbar">
        <div style={{ flex: 1 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
            <strong>Daily goal</strong>
            <span className="label">
              {xp.today} / {xp.goal} XP
            </span>
          </div>
          <div className="meter" role="progressbar" aria-label="Daily goal" aria-valuenow={xp.today} aria-valuemax={xp.goal}>
            <i style={{ width: `${Math.max(goalPct, 4)}%` }} />
          </div>
          <div className="week" style={{ marginTop: 10, justifyContent: "space-between" }}>
            {xp.week.map((d) => (
              <span key={d.day} className={`${d.active ? "on" : ""} ${d.day === todayKey ? "today" : ""}`}>
                {d.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      <nav className="path" aria-label="Your path">
        <PathLine current={current} />
        {steps.map((s, i) => {
          const cls = `node ${s.locked ? "locked" : s.done ? "done" : s.color}${i === current ? " current" : ""}`;
          // Each stop drops into place down the path, one after another.
          const anim = {
            style: { x: WIND[i % WIND.length] },
            initial: { opacity: 0, y: 18, scale: 0.9 },
            animate: { opacity: 1, y: 0, scale: 1 },
            transition: { delay: 0.05 + i * 0.045, type: "spring" as const, stiffness: 320, damping: 22 },
          };
          const body = (
            <>
              {i === current && <span className="here">Start here</span>}
              <span className="disc">{s.locked ? <Lock /> : s.done ? <Check /> : s.icon}</span>
              {s.badge ? <span className="badge">{s.badge}</span> : null}
              <span className="name">{s.name}</span>
              <span className="sub">{s.sub}</span>
            </>
          );
          return s.locked ? (
            <motion.div key={s.href} className={cls} {...anim} aria-disabled="true">
              {body}
            </motion.div>
          ) : (
            <MotionLink key={s.href} href={s.href} className={cls} {...anim}>
              {body}
            </MotionLink>
          );
        })}
      </nav>
    </>
  );
}
