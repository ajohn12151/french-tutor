// Unit tests for the Talk comprehension gate.
//   node --test scripts/test-gate.mjs
//
// Runs against a throwaway database so it never touches your real progress.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

register("./ts-resolve-hook.mjs", import.meta.url);

const dir = mkdtempSync(join(tmpdir(), "ft-test-"));
// In-memory sql.js database: never touches real progress.
await (await import("../lib/db.ts")).initDb();

const { addCard, grade, Rating } = await import("../lib/srs.ts");
const { talkGate, GATE_CONFIG } = await import("../lib/gate.ts");
const { logImmersion, updateProfile } = await import("../lib/store.ts");

test("Talk is open from the start, with progress still reported", () => {
  const gate = talkGate("fr");
  assert.equal(gate.unlocked, true);
  assert.equal(gate.reason, "open");
  assert.equal(gate.coreMastered, 0);
});

test("placement credit unlocks immediately when not starting from zero", () => {
  updateProfile({ cefr_level: "B1", placed_at: new Date().toISOString() });
  const gate = talkGate("fr");
  assert.equal(gate.unlocked, true);
  assert.equal(gate.reason, "placement_credit");

  // Reset for the remaining tests, which exercise the non-credited path.
  updateProfile({ cefr_level: "A0", placed_at: null });
});

// "de" has no bundled deck, so ten mastered cards are the whole deck.
test("mastering the core deck alone is not enough without immersion hours", () => {
  for (let i = 0; i < 10; i++) {
    const id = addCard({ lang: "de", type: "vocab", front: `word ${i}`, back: `mot${i}`, origin: "core" });
    grade(id, Rating.Easy); // New -> Review (Easy skips the learning steps)
  }
  const gate = talkGate("de");
  assert.ok(gate.coreMastered / gate.coreTotal >= GATE_CONFIG.coreFractionRequired);
  assert.equal(gate.reason, "open", "immersion hours are still missing");
});

test("adding enough logged immersion unlocks the gate", () => {
  logImmersion("de", GATE_CONFIG.minImmersionMinutes, "just_right");
  const gate = talkGate("de");
  assert.equal(gate.unlocked, true);
  assert.equal(gate.reason, "threshold_met");
});

test("the gate measures the whole bundled deck, not just the words met so far", async () => {
  const { coreDeck } = await import("../lib/core-vocab.ts");
  assert.equal(talkGate("fr").coreTotal, coreDeck("fr").length);
});

process.on("exit", () => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* windows sometimes holds the file handle; harmless in a temp dir */
  }
});

test("each language keeps its own level and demo unlock", async () => {
  const { setActiveLanguage, getProfile, unlockDemo } = await import("../lib/store.ts");
  setActiveLanguage("fr");
  updateProfile({ cefr_level: "B1", placed_at: new Date().toISOString() });
  setActiveLanguage("es");
  assert.equal(getProfile().cefr_level, "A0");
  assert.equal(talkGate("es").reason, "open");
  unlockDemo();
  assert.equal(talkGate("es").reason, "demo");
  setActiveLanguage("fr");
  assert.equal(getProfile().cefr_level, "B1");
  assert.throws(() => setActiveLanguage("xx"));
});
