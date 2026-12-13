// Tests for frequency-list coverage.
//   node --test scripts/test-frequency.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

register("./ts-resolve-hook.mjs", import.meta.url);

const dir = mkdtempSync(join(tmpdir(), "ft-freq-"));
// In-memory sql.js database: never touches real progress.
await (await import("../lib/db.ts")).initDb();

const { loadFrequencyList, coverage } = await import("../lib/frequency.ts");
const { getPack } = await import("../lib/languages/index.ts");
const { db } = await import("../lib/db.ts");

const pack = getPack("fr");

test("the frequency list loads and looks like spoken French", () => {
  const list = loadFrequencyList(pack);
  assert.equal(list.length, 1000, "expected 1000 entries — run scripts/fetch-frequency.mjs");

  // In a dialogue corpus the personal pronouns rank very high. In a written
  // corpus they would not. This is the check that we sourced the right kind of list.
  const rankOf = (w) => list.find((e) => e.word === w)?.rank ?? Infinity;
  assert.ok(rankOf("je") < 20, `"je" should be top-20 in a spoken corpus, got ${rankOf("je")}`);
  assert.ok(rankOf("tu") < 40, `"tu" should be top-40 in a spoken corpus, got ${rankOf("tu")}`);

  // Counts must descend — otherwise the ranking is meaningless.
  for (let i = 1; i < 50; i++) {
    assert.ok(list[i].count <= list[i - 1].count, `counts must be non-increasing at rank ${i}`);
  }
});

test("accented corpus words match unaccented speech, and vice versa", () => {
  db().prepare("DELETE FROM sessions").run();

  // "être" and "à" carry accents in the corpus. A learner transcript may or may
  // not. Both spellings must count.
  const transcript = JSON.stringify([
    { role: "learner", text: "je veux etre a la maison", at: "" },
    { role: "tutor", text: "tres bien", at: "" },
  ]);
  db()
    .prepare("INSERT INTO sessions (lang, mode, transcript) VALUES ('fr', 'conversation', ?)")
    .run(transcript);

  const report = coverage(pack, 1000);
  assert.ok(report.known > 0, "should have matched at least some words");

  const list = loadFrequencyList(pack);
  const hasEtre = list.some((e) => e.word === "être");
  if (hasEtre) {
    // If "être" is in the list, the unaccented "etre" the learner said must have counted.
    assert.ok(
      report.known >= 5,
      `expected accented corpus words to match unaccented speech; known=${report.known}`,
    );
  }
});

test("coverage counts only what you produced, not what the tutor said", () => {
  db().prepare("DELETE FROM sessions").run();

  const tutorOnly = JSON.stringify([
    { role: "tutor", text: "bonjour comment allez vous aujourd hui", at: "" },
  ]);
  db()
    .prepare("INSERT INTO sessions (lang, mode, transcript) VALUES ('fr', 'conversation', ?)")
    .run(tutorOnly);

  const report = coverage(pack, 1000);
  assert.equal(report.known, 0, "hearing a word is not evidence you can produce it");
});

test("nextUp suggests content words, never function words", () => {
  db().prepare("DELETE FROM sessions").run();
  const report = coverage(pack, 1000);

  assert.ok(report.nextUp.length > 0);
  const list = loadFrequencyList(pack);
  for (const word of report.nextUp) {
    const entry = list.find((e) => e.word === word);
    assert.ok(entry, `${word} should be in the list`);
    assert.equal(entry.isFunctionWord, false, `${word} should not be a function word`);
  }
});

test("estimated coverage is a real fraction", () => {
  db().prepare("DELETE FROM sessions").run();
  const empty = coverage(pack, 1000);
  assert.equal(empty.estimatedCoverage, 0);

  db()
    .prepare("INSERT INTO sessions (lang, mode, transcript) VALUES ('fr', 'conversation', ?)")
    .run(JSON.stringify([{ role: "learner", text: "de je est pas le que la", at: "" }]));

  const some = coverage(pack, 1000);
  assert.ok(some.estimatedCoverage > 0 && some.estimatedCoverage < 1);
  // The seven most frequent words alone carry a meaningful share of running text.
  assert.ok(
    some.estimatedCoverage > 0.05,
    `top-7 words should cover >5% of running words, got ${(some.estimatedCoverage * 100).toFixed(1)}%`,
  );
});
