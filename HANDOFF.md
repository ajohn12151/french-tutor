# Handoff

State of the app as of 2026-12-25. This note is for the next session working on it.

## What's live

https://french-tutor-peach.vercel.app. Every push to `main` deploys it through Vercel. The last deploy was `6248a09`.

- **How it runs:** fully in the browser.
  - Progress is stored in SQLite (sql.js), saved to IndexedDB.
  - Claude calls use the visitor's own key, kept in localStorage. Never log it, store it on a server or sync it.
- **Model:** the default ("mix") uses Haiku 5.5 for chat, placement and drills, and Sonnet 5.5 for analysis. Settings can switch it to Haiku for everything (cheapest) or to Sonnet/Opus. Alan wants API costs as low as they can be while everything still works.
- **Playback:** 3,518 recorded clips (Piper TTS) in `public/audio/<lang>/`. Each clip is looked up by a hash of its text (`lib/speech/audio.ts`, `data/audio-index.json`). Text without a clip falls back to the phone's own voices.
  - To add clips, run `scripts/collect-audio-texts.mjs` then `scripts/make-audio.py`.
- **Mic:** Whisper runs in the browser (`lib/speech/whisper.ts` and its worker).
  - Model: whisper-base, or whisper-tiny on iPhone.
  - If Whisper can't run on a device, the mic falls back to the browser's own recognizer.
  - Settings has a Sound check (beep, voice, mic) and a choice of mic engine.
- **Retry and go back:** in flashcards (Review), Core words, Sound pairs and drills. In Review, re-answering a card replaces its grade instead of adding a second one (`undoReview` in `lib/srs.ts`).
- **Optional login and sync (Supabase):** built but not switched on.
  - Code: `lib/sync.ts`, `app/SyncCard.tsx`, `supabase/schema.sql`. Setup steps are in the README.
  - It needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel. Never the service_role key.

## Core words

Commit `148c39b`, with later fixes.

- **Decks:** bundled French and Spanish core decks with a gloss, an example sentence and a translation for each word.
  - French: 851 words, in `data/fr-core.json`. Spanish: 873 words, in `data/es-core.json`.
  - Every entry was reviewed once. They work without an API key.
- **French cleanup:** fixed minimal pairs that weren't really minimal (temps/tant, père/pré, un/une) and the e/è note. Elided fragments (c', l', j'…) count as function words.
- **Pacing:** new words arrive in frequency order, 15 a day by default. Settings offers 5/10/15/20/30 (`lib/core-vocab.ts`).
- **Lesson:** hear the word and its sentence, say it, and it joins Review. The Talk gate measures the whole deck.

## Fixed 2026-12-25: iPhone Talk, placement, Decode, Shadow

Alan reported (iPhone, iOS 18+, Safari tab): no sound in Talk, placement, Decode and Shadow; the mic
caught only about 3 words; placement gave the wrong level. Causes and fixes:

- **Silence.** Every line that isn't pre-recorded used the phone's speech synthesis, and his iPhone
  has no French voice. Now the same Piper voice runs in the browser: `lib/speech/piper.worker.ts`
  (ONNX Runtime + the espeak phonemizer in `lib/speech/vendor/`), model from Hugging Face cached with
  the Cache API, client in `lib/speech/piper.ts`. Boot starts the download; `VoiceCheck` shows
  progress. Replies play sentence by sentence and are generated while the previous one plays.
- **One audio element for everything**, primed with silence on the first tap (`unlockAudio`), so
  iPhone lets later lines play by themselves.
- **Mic.** iPhone now defaults to Apple's recognizer (much better than whisper-tiny). Results are
  rebuilt from the whole list each event (Safari re-sends them), and recognition restarts if Safari
  ends it mid-thought. Tap Echo = "I'm done" (`finish()`). Whisper: quieter speech threshold, longer
  silence window, 45 s cap. Its ONNX Runtime files are now served from `/ort/`, not jsdelivr.
- **Talk is open from the start** (`lib/gate.ts` always unlocks; progress still shown).
- **Placement**: silence makes the tutor ease off instead of ending the test; scoring runs on Sonnet.
- **Teaching**: `levelCoaching` in `lib/anthropic.ts` gives beginners choices and model answers.

Follow-up the same day: on his iPhone, Echo's voice worked once and then the downloads failed with
a memory error. Whisper plus the voice was too much for the page. iPhone now always uses Apple's
recognizer (no Whisper option there), the voice download streams into the Cache API instead of being
held twice in memory, and the ONNX session uses lean settings. Spanish on iPhone uses
es_MX-ald-medium (63 MB) instead of es_MX-claude-high (114 MB). Don't switch French to
fr_FR-siwis-low: it has no nasal vowels. The mic waits longer when the last word heard can't end a
sentence ("et", "de", "je"…; `endsMidSentence` in `lib/speech/browser.ts`).

Later the same day: Progress page rebuilt with charts (14-day speaking bars, skill meters, ring,
review accuracy; one hue per chart, table view under the bar chart). `motion` added for the path,
Talk bubbles and Echo's halo, with `MotionConfig reducedMotion="user"` in Boot. Sound pairs and
Core words judge single words with `lib/speech/match.ts` (sound keys, the recognizer's alternatives,
near misses); Core words stops listening as soon as the word shows up. Tapping "Listening…" ends a
turn on both screens.

Skin v2 (end of globals.css): glass and glow. Static night-sky `Aurora` behind frosted glass
panels (kept static: animating under backdrop-filter stalls phones), glossy candy buttons with a
glow in their own colour, path stops as glossy orbs joined by a measured `PathLine` trail, Echo in
a glass orb in Talk with a sticky mic dock. `scripts/ios-speech-test.cjs` runs every speaking and
listening screen with a fake Safari recognizer; run it after any speech change.

Mic on iPhone, Apple recognizer path: Safari applies navigator.audioSession.type even while
recording (WebCore MediaSessionManagerCocoa: a category override beats the capture category), so
"playback" there means the mic records silence. The recognizer now sets "play-and-record" while
open (`micOpen` in browser.ts), stops any playing clip first and starts 150 ms later; nothing else
switches the session back until it closes. This is why the tap-started screens (pairs, core words,
review, sound check) heard nothing. The test harness enforces the same rule.

Tested in headless Chromium with a fake mic and mocked Claude replies: the tutor spoke, Whisper heard
the full sentence, the tutor answered. Not yet confirmed on Alan's iPhone, and Apple's recognizer
path can't be tested off-device.

## Next: Mandarin and Hindi

The plan is in `PLAN.md`, under "Next: Mandarin and Hindi". The order is Mandarin first, then Hindi. Do the shared fixes first, with tests:

- splitting text into words;
- answer grading that keeps `\p{M}`;
- tone pairs;
- fonts;
- a `transliteration` field.

Then build each pack. Alan wants this only once French and Spanish are "perfect". Don't start it until he says so.

## What needs Alan

- **His Anthropic API key.** He has added his key to the app on his phone. Never ask him to paste it into chat. Real conversations can only be tested with a key.
- **Testing on his iPhone:** Talk, placement, Decode, Shadow and Say it, after the 2026-12-25 fixes. He uses Safari on iPhone and also a laptop.
- **Supabase:** his project URL and anon key, after he runs `supabase/schema.sql` and sets the Site URL and redirect URLs. Then get his OK before adding them to Vercel and redeploying.

## Rules

- Commit only as Alan John (the global git config), with no Claude attribution lines.
- Keep secrets and personal learning data out of git. `*.db*` is gitignored. `.env.local.example` is excluded through `.git/info/exclude`.
- Before handing off, run `npm test`, `npx tsc --noEmit` and `next build`.
