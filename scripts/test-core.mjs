// Unit tests for the bundled core deck and its daily pacing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-resolve-hook.mjs", import.meta.url);

await (await import("../lib/db.ts")).initDb();
const { coreDeck, introduceToday } = await import("../lib/core-vocab.ts");

test("decks are bundled and every card is complete", () => {
  for (const lang of ["fr", "es"]) {
    const deck = coreDeck(lang);
    assert.ok(deck.length > 800, `${lang} deck has ${deck.length} words`);
    assert.equal(new Set(deck.map((w) => w.word)).size, deck.length, `${lang} has duplicates`);
    for (const w of deck) {
      assert.ok(w.gloss && w.example && w.exampleEn, `${lang} ${w.word} is incomplete`);
      assert.ok(!/['’]$/.test(w.word), `${lang} ${w.word} is an elided fragment`);
    }
  }
});

test("introduces a fixed number per day, in frequency order, idempotently", () => {
  const first = introduceToday("es", 15);
  assert.equal(first.today.length, 15);
  assert.deepEqual(first.today.map((w) => w.word), coreDeck("es").slice(0, 15).map((w) => w.word));
  const again = introduceToday("es", 15);
  assert.equal(again.today.length, 15, "a second visit the same day adds nothing");
  assert.equal(again.introduced, 15);
  const more = introduceToday("es", 20);
  assert.equal(more.today.length, 20, "raising the limit tops up today's batch");
});
