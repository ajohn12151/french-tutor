// Lists every target-language line the app can play from bundled content, so
// scripts/make-audio.py can pre-record it. Output: JSON {lang: [text, ...]} on stdout.
import { register } from "node:module";
import { readFileSync } from "node:fs";

register("./ts-resolve-hook.mjs", import.meta.url);
const { getPack } = await import("../lib/languages/index.ts");
const { minimalPairs } = await import("../lib/pairs.ts");

const json = (p) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const out = {};
for (const lang of ["fr", "es"]) {
  const texts = new Set();
  for (const w of json(`${lang}-core.json`).words) {
    texts.add(w.word);
    texts.add(w.example);
  }
  for (const p of minimalPairs(getPack(lang))) {
    texts.add(p.a.word);
    texts.add(p.b.word);
  }
  const drills = json(`${lang}-starter-drills.json`);
  drills.shadow.forEach((s) => texts.add(s));
  drills.decode.forEach((d) => (texts.add(d.careful), texts.add(d.fast)));
  texts.add(lang === "es" ? "Hola, ¿cómo estás?" : "Bonjour, comment ça va ?"); // Settings sound check
  out[lang] = [...texts].map((t) => t.trim()).filter(Boolean);
}
process.stdout.write(JSON.stringify(out));
