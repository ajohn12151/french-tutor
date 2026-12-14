// Unit tests for minimal-pair extraction and matching.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-resolve-hook.mjs", import.meta.url);

const { minimalPairs, whichWordHeard } = await import("../lib/pairs.ts");
const { getPack } = await import("../lib/languages/index.ts");

const pairs = minimalPairs(getPack("fr"));
const find = (w) => pairs.find((p) => p.a.word === w);

test("pairs come from phoneme trouble spots, split into word + gloss", () => {
  assert.ok(pairs.length >= 8);
  assert.deepEqual(find("tu").b, { word: "tout", gloss: "all" });
  assert.deepEqual(find("plein").b, { word: "pleine", gloss: "full, f" });
});

test("matching is accent- and case-insensitive and picks the right side", () => {
  assert.equal(whichWordHeard("Tout", find("tu")), "b");
  assert.equal(whichWordHeard("tu", find("tu")), "a");
  assert.equal(whichWordHeard("pleine", find("plein")), "b");
  assert.equal(whichWordHeard("plein", find("plein")), "a");
  assert.equal(whichWordHeard("peut-être", find("tu")), null);
});

test("Spanish stress pairs keep accents, since the accent is the difference", () => {
  const es = minimalPairs(getPack("es"));
  const papa = es.find((p) => p.a.word === "papá");
  assert.equal(whichWordHeard("Papá", papa), "a");
  assert.equal(whichWordHeard("papa", papa), "b");
  const perro = es.find((p) => p.a.word === "pero");
  assert.equal(whichWordHeard("perro", perro), "b");
});
