# Plan: public demo

Agreed 2026-12-13. Goal: anyone can try the tutor from a link, paying with their own Claude API key,
and it costs me nothing to host.

## State before this work

- Builds, typechecks, 17 unit tests pass, runs locally.
- Single-user: one SQLite file (`node:sqlite`) read by route handlers *and* server components, plus a
  server-side `ANTHROPIC_API_KEY`. Neither works on Vercel's serverless runtime.
- Model hard-coded to `claude-opus-5`.
- Talk mode is gated behind 20h of logged immersion and a mastered core deck. A visitor would never
  get to see it.

## Decisions

| Question | Decision |
|---|---|
| Where learner data lives | **SQLite in the browser** (sql.js/WASM), persisted to IndexedDB. Same schema and queries, nothing to sign up for. |
| Where the API key lives | The visitor's `localStorage`. The browser calls `api.anthropic.com` directly. The key never touches my server, because there is no server code any more. |
| Talk gate | Keep it, and add an "Unlock Talk for a demo" link on the lock card. |
| Model | Sonnet 5.5 by default. Settings has a picker for Opus 5.5 and Haiku 5.5. |
| Scope | Demo-ready, **plus** a minimal-pair phoneme drill and **plus** import/export of `tutor.db`. |
| Hosting | Vercel free tier, static/client-only. |

## Work

1. Move the `app/api/*` handlers into `lib/api/*`. A small client-side dispatcher calls them in the
   browser, so the page code keeps its `fetch("/api/...")` shape.
2. Replace `node:sqlite` with a sql.js adapter that has the same `prepare().get/all/run` surface,
   and save to IndexedDB after writes.
3. Server components (home, progress, post-session review) become client components that wait
   for the DB.
4. First-run screen: where to get a key, a note that it stays in this browser, which browsers support
   Web Speech (Chrome, Edge, Safari; not Firefox), and a model picker.
5. Settings: change key/model, import an existing `tutor.db`, export a backup, reset.
6. Minimal-pair drill: hear one word of a pair (tu/tout, vin/vent, ...), say which it was, then say
   it yourself and check what the recognizer heard.
7. Deploy to Vercel, then record a demo GIF and screenshots for the portfolio.

## Second round (agreed later the same day)

| Question | Decision |
|---|---|
| Look | "Two voices at dusk": deep night-blue ground, parchment text. Amber is only ever the tutor and sage is only ever you, so the screen says whose turn it is. Literata for target-language text, Atkinson Hyperlegible for the interface. The one bold element is the voice orb: sage breathing while listening, ripples while it hears words, amber rings while the tutor speaks, an arc while it thinks. Respects reduced motion. |
| Languages | Alan is learning these himself. **Spanish first** (done: Mexico-City pack, frequency list, minimal pairs incl. stress pairs like papa/papá), then Mandarin and Hindi with pinyin/romanization. The home title is the language picker; each language keeps its own level, deck and demo unlock. |
| Personal setup | Use the deployed site with his own key, and export/import `tutor.db` between devices. A home-screen nudge asks for a backup every two weeks. Cross-device sync later. |
| Deploy | Alan imports `ajohn12151/french-tutor` at vercel.com/new (no env vars: the key is BYO). Pushes to `main` redeploy. |

## Still out of scope

Mandarin and Hindi packs, cross-device sync, ElevenLabs voice, tuning the gate thresholds,
server-side refusal fallbacks for Sonnet 5.5.

## Third round: "Echo" redesign (done)

Alan asked for "a crazy good duolingo type but different UI". The result is a game-style look on a dark
grape background (not Duolingo's white and green, and no owl). Echo is an original speech-bubble
mascot and is also the microphone: tangerine when the tutor speaks, mint when it listens, violet when
it thinks. Home has streak and XP pills, a daily goal, and a winding practice path. Sound pairs plays
as a lesson with a verdict sheet and a confetti finish. XP and streaks are derived from existing
tables (`lib/xp.ts`), and sound-pairs rounds are now logged as `sessions` rows with mode `pairs`.

## Next: Mandarin and Hindi (ready to start, not started)

Order: **Mandarin first, then Hindi**, unless Alan says otherwise. Each one is a pack plus a few
fixes in shared code, which has so far only seen Latin script.

### Shared fixes both need (do these first, with tests)

1. **Tokenising.** `lib/frequency.ts` splits on `[^\p{L}-]`. That drops Devanagari vowel signs
   (`\p{M}`) and can't split Chinese at all, because Chinese has no spaces. Use
   `Intl.Segmenter(lang, { granularity: "word" })`, which Chrome, Safari and Node all have.
2. **Spoken-answer grading.** `lib/srs.ts` strips `[^\p{L}\p{N}\s']`, which deletes Hindi matras
   too. Keep `\p{M}`, and for Chinese compare characters with whitespace and punctuation removed.
3. **Minimal pairs.** Mandarin tone pairs (mā/mǎ) come back from the recognizer as characters, so a
   pair's `word` must be the hanzi and the pinyin goes in the gloss. Check that `fold()` doesn't
   strip the Devanagari nukta (it's in `\p{Diacritic}`).
4. **Fonts.** Literata has no CJK or Devanagari glyphs. Add Noto Serif SC and Noto Serif Devanagari
   (or Tiro Devanagari Hindi) to `--serif`. Baloo 2 already covers Devanagari for the UI.
5. **`scriptSupport` in the UI.** Show romanization under target text when the pack sets
   `transliteration`: pinyin with tone marks, and Hindi in a Latin romanization (pick ISO 15919 or a
   simpler learner-friendly one). Add a toggle to hide it once you're reading.

### Mandarin pack (`zh`, `zh-CN`)
- FSI Category IV: about 2,200 hours. Set `hoursToConversational` honestly.
- Trouble spots: the four tones and tone sandhi (3-3, 不, 一), retroflex vs alveolar (zh/z, ch/c,
  sh/s), j/q/x, ü, -n vs -ng, measure words, aspect 了/过/着, 是 vs 在.
- Frequency list: `npm run fetch-frequency -- zh` (hermitdave zh_cn), plus a hand-curated
  function-word list like the French and Spanish ones.
- Scenarios set in Beijing or Taipei. Choose Simplified vs Traditional once (Simplified + zh-CN is
  the default).

### Hindi pack (`hi`, `hi-IN`)
- FSI Category III: about 1,100 hours.
- Trouble spots: aspirated vs unaspirated stops (क/ख, ग/घ), retroflex vs dental (ट/त, ड/द),
  short vs long vowels, nasalisation, gender and agreement, postpositions and the oblique case, the
  ergative ने in the perfective.
- Frequency list: `npm run fetch-frequency -- hi`, plus function words.

### Bundled content rule (applies to both)
Anything that needs Claude only once ships in the bundle so it works without a key, exactly like
French and Spanish: `data/<lang>-core.json` (core deck: word, gloss, example, translation) and
`data/<lang>-starter-drills.json` (Shadow and Decode starter lines), plus the pack's minimal pairs.
Each is written once, then checked by an independent reviewer pass (every entry, not a sample) before
it ships, and `scripts/test-core.mjs` gets the new language added. Register the files in
`lib/core-vocab.ts` (DECKS) and `lib/api/drill.ts` (STARTERS). For Mandarin the core `word` is the
hanzi and the pinyin goes in the gloss; for Hindi the word is Devanagari with romanization in the gloss.

### Check before starting
- That Chrome on Android and Safari on iOS have zh-CN and hi-IN voices for the Web Speech API, and
  that recognition works for both. Test on Alan's phone.
- That the prompts produce characters and Devanagari, not romanization only.
