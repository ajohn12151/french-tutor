// Unit tests for XP and streaks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-resolve-hook.mjs", import.meta.url);

await (await import("../lib/db.ts")).initDb();
const { streak, localDay, sessionXp, xpSummary, logPairsRound } = await import("../lib/xp.ts");

const day = (offset) => {
  const d = new Date(2026, 11, 13, 12);
  d.setDate(d.getDate() + offset);
  return localDay(d);
};
const now = new Date(2026, 11, 13, 12);

test("streak counts consecutive days back from today", () => {
  assert.equal(streak(new Set([day(0), day(-1), day(-2), day(-4)]), now), 3);
});

test("nothing yet today keeps yesterday's streak alive", () => {
  assert.equal(streak(new Set([day(-1), day(-2)]), now), 2);
  assert.equal(streak(new Set([day(-2)]), now), 0);
});

test("session XP: speaking time, with a floor; pairs by correct answers", () => {
  assert.equal(sessionXp("conversation", 180, null), 30);
  assert.equal(sessionXp("conversation", 3, null), 5);
  assert.equal(sessionXp("pairs", 0, JSON.stringify({ correct: 7, total: 10 })), 19);
});

test("a logged pairs round counts toward today's XP and the streak", () => {
  logPairsRound("es", 4, 10, 120);
  const s = xpSummary("es");
  assert.equal(s.today, 13);
  assert.equal(s.streak, 1);
  assert.equal(s.week.at(-1).active, true);
});
