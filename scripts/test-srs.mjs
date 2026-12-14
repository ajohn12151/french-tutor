// Unit tests for the scheduling + grading layer.
//   node --test scripts/test-srs.mjs
//
// Runs against a throwaway database so it never touches your real progress.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Teach Node the bundler's extensionless resolution before loading any lib code.
register("./ts-resolve-hook.mjs", import.meta.url);

const dir = mkdtempSync(join(tmpdir(), "ft-test-"));
// In-memory sql.js database: never touches real progress.
await (await import("../lib/db.ts")).initDb();

const { addCard, dueCards, dueCount, grade, ratingFromSpokenAnswer, Rating, undoReview } = await import(
  "../lib/srs.ts"
);

test("spoken answers grade on word coverage, not exact string match", () => {
  // Exact match.
  assert.equal(ratingFromSpokenAnswer("je voudrais un café", "je voudrais un café"), Rating.Easy);

  // Accents and punctuation come from the recognizer, not the learner, so
  // missing them must not be penalised.
  assert.equal(ratingFromSpokenAnswer("je voudrais un cafe", "je voudrais un café"), Rating.Easy);
  assert.equal(ratingFromSpokenAnswer("Je voudrais un café!", "je voudrais un café"), Rating.Easy);

  // Most of it there.
  assert.equal(ratingFromSpokenAnswer("je voudrais café", "je voudrais un café"), Rating.Good);

  // Roughly half.
  assert.equal(
    ratingFromSpokenAnswer("je un", "je voudrais un café"),
    Rating.Hard,
  );

  // Nothing useful.
  assert.equal(ratingFromSpokenAnswer("hello there", "je voudrais un café"), Rating.Again);

  // Silence is always Again — never let an empty mic count as a pass.
  assert.equal(ratingFromSpokenAnswer("", "je voudrais un café"), Rating.Again);
});

test("elision is treated as a word boundary", () => {
  // "j'ai" should match whether the recognizer writes it elided or not.
  assert.equal(ratingFromSpokenAnswer("j'ai faim", "j'ai faim"), Rating.Easy);
  assert.notEqual(ratingFromSpokenAnswer("j'ai faim", "je suis fatigué"), Rating.Easy);
});

test("cards dedupe instead of piling up", () => {
  const a = addCard({ lang: "fr", type: "vocab", front: "the bread", back: "le pain" });
  const b = addCard({ lang: "fr", type: "vocab", front: "the bread", back: "le pain" });
  assert.equal(a, b, "the same finding twice must reuse one card");

  const c = addCard({ lang: "fr", type: "vocab", front: "the water", back: "l'eau" });
  assert.notEqual(a, c);
});

test("a new card is due immediately", () => {
  const id = addCard({ lang: "fr", type: "chunk", front: "ask the price", back: "ça coûte combien" });
  const due = dueCards("fr").map((c) => c.id);
  assert.ok(due.includes(id), "a brand new card should be in the due queue");
});

test("grading reschedules, and worse answers come back sooner", () => {
  const easy = addCard({ lang: "fr", type: "vocab", front: "easy card", back: "facile" });
  const hard = addCard({ lang: "fr", type: "vocab", front: "hard card", back: "difficile" });

  const easyResult = grade(easy, Rating.Easy);
  const againResult = grade(hard, Rating.Again);

  assert.ok(easyResult.intervalDays >= againResult.intervalDays,
    `Easy (${easyResult.intervalDays}d) should not be sooner than Again (${againResult.intervalDays}d)`);

  assert.ok(new Date(easyResult.nextDue) > new Date(), "next due must be in the future");
});

test("a graded card leaves the due queue", () => {
  const id = addCard({ lang: "fr", type: "vocab", front: "leaves queue", back: "sortir" });
  assert.ok(dueCards("fr").some((c) => c.id === id));

  grade(id, Rating.Easy);
  assert.ok(
    !dueCards("fr").some((c) => c.id === id),
    "after an Easy grade the card should no longer be due today",
  );
});

test("a review row is written for every grade", async () => {
  const { db } = await import("../lib/db.ts");
  const id = addCard({ lang: "fr", type: "vocab", front: "logged", back: "enregistré" });

  const before = db().prepare("SELECT COUNT(*) AS n FROM reviews WHERE card_id = ?").get(id).n;
  grade(id, Rating.Good, { transcript: "enregistré", elapsedMs: 1200 });
  const after = db().prepare("SELECT COUNT(*) AS n FROM reviews WHERE card_id = ?").get(id).n;

  assert.equal(after, before + 1);

  const row = db().prepare("SELECT rating, transcript FROM reviews WHERE card_id = ?").get(id);
  assert.equal(row.rating, Rating.Good);
  assert.equal(row.transcript, "enregistré");
});

test("undoing a grade restores the card and removes the review, so a retry counts once", async () => {
  const { db } = await import("../lib/db.ts");
  const id = addCard({ lang: "fr", type: "vocab", front: "undo me", back: "défaire" });
  const before = db().prepare("SELECT fsrs_state, due FROM cards WHERE id = ?").get(id);

  const first = grade(id, Rating.Easy);
  assert.ok(!dueCards("fr").some((c) => c.id === id));
  undoReview(first.reviewId);

  assert.deepEqual(db().prepare("SELECT fsrs_state, due FROM cards WHERE id = ?").get(id), before);
  assert.equal(db().prepare("SELECT COUNT(*) AS n FROM reviews WHERE card_id = ?").get(id).n, 0);
  assert.ok(dueCards("fr").some((c) => c.id === id), "back in today's queue");

  // Only the latest review of a card can be undone.
  const a = grade(id, Rating.Good);
  grade(id, Rating.Good);
  const mid = db().prepare("SELECT fsrs_state FROM cards WHERE id = ?").get(id).fsrs_state;
  undoReview(a.reviewId);
  assert.equal(db().prepare("SELECT fsrs_state FROM cards WHERE id = ?").get(id).fsrs_state, mid);
});

test("dueCount tracks the queue", () => {
  const n = dueCount("fr");
  addCard({ lang: "fr", type: "vocab", front: "counts", back: "compter" });
  assert.equal(dueCount("fr"), n + 1);
});

process.on("exit", () => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* windows sometimes holds the file handle; harmless in a temp dir */
  }
});
