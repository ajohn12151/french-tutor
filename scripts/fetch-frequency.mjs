/**
 * Download a real spoken-language frequency list.
 *   node scripts/fetch-frequency.mjs [fr|es|zh|hi]   (default: fr)
 *
 * Source: hermitdave/FrequencyWords (MIT), derived from the OpenSubtitles 2018
 * corpus. Film and TV dialogue is the closest large open corpus to actual
 * conversational speech — which matters, because the "first 1,000 words cover
 * most of a language" figure comes from SPOKEN corpora. A written-text list
 * would be the wrong shape and would quietly undercut the whole premise.
 *
 * This is deliberately a download rather than generated content: a model-invented
 * frequency ordering would look plausible and be wrong.
 *
 * French and Spanish have hand-curated function-word lists so drills can weight
 * toward content words. Chinese and Hindi don't yet; every word is treated as a
 * content word until someone does that work.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const FR_FUNCTION_WORDS = new Set([
  // elided forms count as the word they shorten
  "c'","l'","j'","d'","qu'","n'","t'","m'","s'","quelqu'","jusqu'","lorsqu'","puisqu'",
  "je","tu","il","elle","on","nous","vous","ils","elles","me","te","se","le","la","les","un","une",
  "des","du","de","d","l","à","au","aux","et","ou","mais","donc","or","ni","car","que","qui","quoi",
  "dont","où","ce","cet","cette","ces","mon","ma","mes","ton","ta","tes","son","sa","ses","notre",
  "nos","votre","vos","leur","leurs","en","y","ne","pas","plus","moins","très","si","oui","non",
  "pour","par","sur","sous","dans","avec","sans","chez","vers","entre","comme","quand","comment",
  "pourquoi","est","sont","suis","es","sommes","êtes","ai","as","a","avons","avez","ont","c","j",
  "n","s","t","m","qu","y","être","avoir",
]);

const ES_FUNCTION_WORDS = new Set([
  "yo","tú","tu","él","el","ella","usted","nosotros","nosotras","vosotros","ellos","ellas","ustedes",
  "me","te","se","nos","os","lo","la","los","las","le","les","un","una","unos","unas","de","del","a",
  "al","y","e","o","u","pero","que","qué","quien","quién","cual","cuál","donde","dónde","cuando",
  "cuándo","como","cómo","por","para","porque","con","sin","en","sobre","entre","hasta","desde",
  "mi","mis","su","sus","tus","nuestro","nuestra","este","esta","esto","ese","esa","eso","aquel",
  "no","sí","si","ya","muy","más","menos","es","son","soy","eres","somos","está","están","estoy",
  "estás","he","has","ha","hemos","han","ser","estar","haber","hay",
]);

const LANGS = {
  fr: {
    name: "French",
    hermitdavePath: "fr/fr_50k.txt",
    wordPattern: /^[a-zà-öø-ÿœæ'-]+$/i,
    functionWords: FR_FUNCTION_WORDS,
  },
  es: {
    name: "Spanish",
    hermitdavePath: "es/es_50k.txt",
    wordPattern: /^[a-zñáéíóúü'-]+$/i,
    functionWords: ES_FUNCTION_WORDS,
  },
  zh: {
    name: "Chinese",
    hermitdavePath: "zh_cn/zh_cn_50k.txt",
    wordPattern: /^[一-鿿]+$/,
    functionWords: new Set(),
  },
  hi: {
    name: "Hindi",
    // Hindi has no 50k-capped file upstream, only the full list.
    hermitdavePath: "hi/hi_full.txt",
    wordPattern: /^[ऀ-ॿ]+$/,
    functionWords: new Set(),
  },
};

const code = process.argv[2] ?? "fr";
const lang = LANGS[code];
if (!lang) {
  console.error(`Unknown language "${code}". Choose one of: ${Object.keys(LANGS).join(", ")}`);
  process.exit(1);
}

const URL = `https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/${lang.hermitdavePath}`;
const OUT_DIR = join(process.cwd(), "data");
const OUT_FILE = join(OUT_DIR, `${code}-frequency-1000.json`);
const WANT = 1000;

console.log(`Fetching ${lang.name} list: ${URL}`);

let text;
try {
  const res = await fetch(URL, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  text = await res.text();
} catch (err) {
  console.error(`\nCould not download the list: ${err.message}\n`);
  console.error("Fetch it manually instead:");
  console.error(`  1. Open ${URL}`);
  console.error(`  2. Save it as data/${code}_source.txt`);
  console.error(`  3. Point this script at the local file (not yet automated — ask for it).`);
  process.exit(1);
}

const entries = [];
let rank = 0;

for (const line of text.split("\n")) {
  const [word, countRaw] = line.trim().split(/\s+/);
  if (!word) continue;

  // Drop numerals and stray punctuation tokens that survive corpus cleaning.
  if (!lang.wordPattern.test(word)) continue;

  rank++;
  entries.push({
    rank,
    word,
    count: Number(countRaw) || 0,
    isFunctionWord: lang.functionWords.has(word),
  });

  if (entries.length >= WANT) break;
}

if (entries.length < WANT) {
  console.error(`Only parsed ${entries.length} usable words — the source format may have changed.`);
  process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(
  OUT_FILE,
  JSON.stringify(
    {
      source: `hermitdave/FrequencyWords — OpenSubtitles 2018 ${lang.name} (${lang.hermitdavePath})`,
      sourceUrl: URL,
      license: "MIT",
      note:
        "Film/TV dialogue frequency, chosen as a spoken-language proxy. Glosses are NOT included — " +
        "they're generated on demand (see lib/core-vocab.ts), because a single out-of-context " +
        "English gloss per word is actively misleading.",
      fetchedAt: new Date().toISOString(),
      count: entries.length,
      words: entries,
    },
    null,
    2,
  ),
  "utf8",
);

const content = entries.filter((e) => !e.isFunctionWord).length;
console.log(`Wrote ${entries.length} words to ${OUT_FILE}`);
console.log(`  ${entries.length - content} function words, ${content} content words`);
console.log(`  top 10: ${entries.slice(0, 10).map((e) => e.word).join(", ")}`);
