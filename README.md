# Speaking tutor (French, Spanish)

A speaking-first language tutor. You talk, it talks back, and afterwards it turns your mistakes into
spoken flashcards. French and Spanish (Mexico) so far; pick the language from the title on the home
screen. Each language keeps its own level, deck and history.

**Live demo:** https://french-tutor-peach.vercel.app. Bring your own Claude API key; it stays in your browser.

The premise: conversational ability comes from **hours of intelligible speaking practice with
targeted correction**. Everything here exists to make those hours denser, not to pretend you need
fewer of them.

---

## How it runs

Everything runs in the browser. There is no backend:

- **Your API key** is kept in the browser's `localStorage`. Requests go straight from the page to
  `api.anthropic.com` (the SDK's browser mode). Nothing logs, stores or forwards the key.
- **Your progress** is a SQLite database ([sql.js](https://sql.js.org), SQLite compiled to WASM)
  saved in IndexedDB. Same schema as the old local version. Settings can export it as `tutor.db`,
  or import one (for example from an older local install; stop that dev server first so its WAL is
  checkpointed).
- **Optional sync**: sign in by email link and that progress database is also saved to your own
  Supabase project, so it follows you between phone and laptop. See
  [Sync across devices](#sync-across-devices-optional). Without it, nothing leaves the browser.
- **Model**: by default Haiku 5.5 for conversation turns and drills, and Sonnet 5.5 only where one
  call decides a lot: scoring your placement and the post-session feedback. Single-model choices are
  in Settings.
- **Audio**: every built-in word, example sentence, sound pair and drill line is a pre-recorded mp3
  in `public/audio/` (made offline with [Piper](https://github.com/rhasspy/piper)), so playback
  doesn't depend on the phone having a voice for the language.
- **Echo's voice**: anything not recorded in advance (Talk replies, placement, Decode and Shadow
  lines) is spoken by the same Piper voice, run in the browser (`lib/speech/piper.worker.ts`, ONNX
  Runtime). One-time download from Hugging Face (63 MB for French; 114 MB for Spanish, or a 63 MB
  Mexican voice on iPhone), kept in the browser's cache. Long replies start playing after the first sentence.
- **Mic**: on iPhone, always Apple's own recognizer (Siri dictation), which is accurate and free and
  leaves memory for Echo's voice. Elsewhere
  [Whisper](https://huggingface.co/onnx-community/whisper-base) runs in the browser (transformers.js,
  Web Worker; one-time ~77 MB download). Settings can switch either way. Tap Echo to end your turn,
  or pause for a few seconds.

So it deploys as a static site (Vercel free tier) and costs the host nothing.

## Setup

### 1. Get an Anthropic API key

1. Go to <https://console.anthropic.com/settings/keys>
2. Sign up or log in
3. **Billing → add a payment method.** There's no usable free tier for the API.
4. **API keys → Create key** → copy it

A 10-minute conversation costs about a cent with the default model mix. The stable part of the tutor's prompt is cached,
so you're mostly paying for your own words and the tutor's replies.

### 2. Run

```bash
npm install
npm run dev             # http://localhost:3000
```

Paste the key on the first-run screen. Open it in **Chrome, Edge, or Safari 14.5+**. Firefox has
speech recognition disabled by default and won't work.

First run: take the placement. Five spoken minutes, and it stops the tutor guessing at your level.
Or skip it and start talking: Talk is open from day one. **Sound pairs** works with no key at all.

---

## Using it on your phone

Microphone access requires a **secure origin**. `localhost` counts; your machine's LAN IP does not —
so `http://192.168.1.x:3000` will load the page but silently fail to get the mic.

**Option A — local HTTPS**

```bash
npm run dev:https
```

Next generates a self-signed certificate. On your phone you'll get a certificate warning; accept it.
Some Android/iOS versions refuse self-signed certs for `getUserMedia` even after you accept, in
which case use option B.

**Option B — Tailscale (more reliable, and works away from home)**

1. Install Tailscale on your PC and your phone, sign into both
2. `tailscale cert <your-machine>.<your-tailnet>.ts.net`
3. Serve Next behind that cert, or use `tailscale serve https / http://localhost:3000`

This gives a genuinely trusted certificate, so the mic works with no warnings.

Once it loads over HTTPS, use your browser's **Add to Home Screen** to get an app icon.

---

## The modes

**Placement** — a spoken conversation that escalates one step at a time until you run out of road.
It's *supposed* to get too hard; where it does is the measurement. Sets your CEFR level and per-skill
scores. Staying quiet is fine: the tutor makes the question easier and moves on. Re-take it whenever
you think it's stale.

**Immersion** — comprehension before production. Watch or listen to native-level content *outside*
the app, then log the minutes and how much you understood. Build the frequency-core deck (the first
~1,000 words, highest frequency first) and drill it in Review. Both are shown as progress; neither
locks Talk.

**Talk** — the core. A task-based scenario at roughly your level, with a goal you have to actually
accomplish. You speak, it replies; tap Echo when you've finished a turn. With beginners the tutor
offers two choices to pick from and model answers to repeat, instead of open questions.
The tutor corrects almost nothing in the moment — it recasts naturally and saves the real corrections
for the review pass, because interrupting flow to fix agreement teaches you to be afraid of speaking.

**Review** — when you end a session, it reads back over what you said and pulls out what's worth
drilling: errors, things you *avoided* saying, words you reached for and missed. Those become
flashcards you answer **out loud**, scheduled with FSRS-6 so they return right before you'd forget.

**Shadow** — sentences from your own conversations, played back so you can speak *along with* them,
not after. Trains rhythm and intonation. (The evidence for shadowing is specifically about prosody
and overall comprehensibility, not individual sounds — so that's what it claims to do.)

**Sound pairs** — minimal pairs for the sounds English speakers merge (*tu*/*tout*, *rue*/*roue*,
*vin*/*vais*, *un*/*une*). You hear one word and pick which it was, then say it and see which word the
recognizer heard. Misses become phoneme flashcards in Review. Runs without an API key.

**Decode** — the same sentences at real conversational speed, with the *ne* dropped and the vowels
swallowed (*chais pas*, *t'as*, *y'a*). This is the gap between the French you can read and the
French people actually speak.

The review step is the point. Talking to a chatbot in French is easy to arrange and doesn't reliably
teach; the correction-and-retention loop is what makes practice compound.

---

## Why it's built this way

| Decision | Reason |
|---|---|
| Talk is **open from day one**, and scales down to beginners | Comprehension still matters, so core words and immersion are tracked, but a tutor that offers choices and model answers lets a beginner speak without rehearsing mistakes. |
| Every Talk session forces you to **speak** | Comprehension alone still leaves a production gap; the skill of producing under time pressure has to be trained directly, not just recognized. |
| Corrections are **saved for after**, not made mid-conversation | Interrupting flow to fix agreement teaches you to fear speaking. The tutor recasts naturally in the moment and the real correction happens in the review pass. |
| Reviews are **spoken**, never multiple choice | Recognition is not recall. Choosing the right option from four is a different skill from producing it under time pressure. |
| **FSRS-6** for scheduling | Roughly 20–30% fewer reviews than SM-2 at the same 90% retention target. |
| Vocabulary comes from **your own conversations** | The first ~1,000 words cover about 94% of casual speech. Past that, generic lists stop paying and what *you* actually reach for matters more. |
| Scenarios are **real tasks** with completion conditions | Task-based practice transfers to real use; abstract roleplay largely doesn't. |
| French **trouble spots are tracked by name** | Nasal vowels, the uvular R, /y/ vs /u/, liaison, gender, fast-speech contractions. These are the known failure modes for English speakers, so they get drilled deliberately. |

Honest timeline: FSI rates French Category I — about **600–750 hours** to professional proficiency,
**350–400** to conversational B1. This app makes hours denser. It does not make them fewer.

---

## Commands

```bash
npm run dev             # dev server
npm run dev:https       # dev server with a local cert, for phone use
npm run fetch-frequency # (re)download the spoken frequency list (add `-- es|zh|hi` for other languages)
npm run test            # unit tests for scheduling, grading, coverage, gate, minimal pairs
npm run typecheck       # tsc --noEmit
npm run build           # production build
```

Your data lives in your browser. Back it up with **Settings → Export tutor.db**.

---

## Layout

```
app/
  page.tsx                     home
  progress/                    hours spoken, skills, vocab coverage, API cost
  session/conversation/        the hands-free conversation loop
  session/placement/           escalating spoken placement test
  session/immersion/           log external immersion + build the frequency-core deck
  session/review/              spoken flashcard drill
  session/drill/[mode]/        shadow | decode
  session/pairs/               minimal-pair hear-then-say drill
  review/[sessionId]/          post-session report
  settings/                    API key, model, import/export/reset data
  Boot.tsx, KeySetup.tsx       loads the in-browser DB; first-run key screen
lib/
  api/                         former route handlers, now run in the browser via apiFetch()
    chat.ts                    streaming tutor turns
    analyze.ts                 repair pass -> findings -> cards
    placement.ts               placement scoring
    review.ts                  due queue + grading
    drill.ts                   shadow + fast-speech material
    session.ts                 session lifecycle + scenario choice
    immersion.ts               log/read immersion minutes + progress
    core-vocab.ts              build/top up the frequency-core deck
  anthropic.ts                 BYO-key browser client, model choice, cached prompt prefix, effort presets
  db.ts                        schema + sql.js connection, persisted to IndexedDB
  pairs.ts                     minimal pairs from the language pack + recognizer matching
  store.ts                     typed row access
  srs.ts                       ts-fsrs wrapper + spoken-answer grading + core-deck mastery
  core-vocab.ts                  frequency-core flashcards (gloss + example), generated via Claude
  gate.ts                        core-deck and immersion progress (Talk is always open)
  frequency.ts                 bundled frequency list + coverage
  useVoiceLoop.ts              shared turn-taking loop
  speech/                      SpeechProvider seam + browser implementation
  languages/                   LanguagePack seam + French and Spanish packs
data/                          downloaded frequency list (bundled)
public/sql-wasm.wasm           SQLite WASM binary (copied from node_modules/sql.js/dist)
scripts/                       setup and test scripts
```

### The two seams

**Speech.** Everything audio goes through `SpeechProvider` (`lib/speech/types.ts`). The browser
implementation is free and works today: recorded clips, plus the same Piper voice generated on the
device for everything else. Swapping in
ElevenLabs is a new file implementing that interface plus one line in `lib/speech/index.ts` — no app
logic changes. Worth doing once you're using this daily, because the app's voice *is* your listening
input.

**Language.** Everything language-specific is in `lib/languages/<code>.ts` (`fr.ts`, `es.ts`).
Adding a language is writing a pack, running `npm run fetch-frequency -- <code>`, and adding one line
to the registry. Chinese and Hindi also need the pack's `scriptSupport` field (pinyin + tone drills;
Devanagari + transliteration).

---

## Sync across devices (optional)

The live demo has sync turned on for its owner. To give your own deployment logins and sync:

1. Create a free project at <https://supabase.com>.
2. **SQL Editor → New query**, paste [`supabase/schema.sql`](supabase/schema.sql), **Run**. It
   creates one `snapshots` table with row-level security, so each user can only read and write
   their own row.
3. **Authentication → URL Configuration**: set **Site URL** to your deployment
   (e.g. `https://your-app.vercel.app`) and add `https://your-app.vercel.app/settings` and
   `http://localhost:3000/settings` to **Redirect URLs**. The email sign-in link lands there.
4. **Project Settings → API**: copy the **Project URL** and the **anon public** key. The anon key
   is meant to be public; row-level security is what protects the data. Never use the
   `service_role` key here.
5. Put them in `.env.local` for local dev, and in your host's environment variables
   (Vercel: **Settings → Environment Variables**), then redeploy:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   ```

6. Open **Settings → Sync across devices**, enter your email, open the link on each device.

How it works: the whole progress database is uploaded as one versioned row a few seconds after
changes and when you leave the tab, and pulled when the app opens or comes back to the front.
The Claude API key and per-device settings are never uploaded. Free-tier projects pause after a
week without use; opening the dashboard wakes them.

---

## Known limits

- **Whisper is slower than the phone's recognizer.** A few seconds per answer on a phone, after a
  one-time 77 MB download. iPhone uses Apple's recognizer by default for that reason.
- **Echo's voice downloads once.** 63 MB (French) or 114 MB (Spanish) the first time; use Wi-Fi.
- **No real pronunciation scoring.** The browser returns text, not phoneme scores. The app infers
  pronunciation problems from what the recognizer *heard* — if you say *tu* and it transcribes
  *tout*, that's a genuine /y/–/u/ signal. It's a decent proxy, not measurement. Phoneme-level
  scoring would mean adding Azure Pronunciation Assessment (it supports fr-FR at phoneme level;
  its prosody and content scores are en-US only).
- **Without sync, data is per browser.** Clearing site data deletes progress; export a backup
  first, or sign in to sync.
- **Sync is last-write-wins on the whole database.** Answer cards on two devices at the same
  moment and the later upload wins. Using one device at a time is safe.
- **A key in `localStorage` is readable by any script on the page.** The site loads no third-party
  scripts, but if that matters to you, remove the key in Settings when you're done.
- **The frequency list is downloaded, not generated.** `npm run fetch-frequency` pulls
  hermitdave/FrequencyWords (MIT, OpenSubtitles 2018 French) — film dialogue, which is the right
  corpus, since the ~94% coverage figure applies to *spoken* language. It was not model-generated
  on purpose: an invented frequency ordering would look plausible and quietly invalidate the whole
  "first 1,000 words" premise.
- **Skill scores move slowly by design.** Each analysed session shifts them 30% toward the new
  observation rather than replacing them, so one bad day doesn't tank your level and one good one
  doesn't promote you.

## Not yet built

- Mandarin and Hindi packs (the seam is there; the content and the pinyin/romanization support
  aren't).
- ElevenLabs voice (interface is there; the implementation isn't)
- The Immersion gate's thresholds (`lib/gate.ts`'s `GATE_CONFIG`) are reasonable defaults, not tuned
  numbers — expect to adjust `coreFractionRequired` and `minImmersionMinutes` once it's clear where
  the gate should actually sit.
- Immersion comprehension is self-reported (minutes + a too-easy/just-right/too-hard bucket) because
  the content is watched outside the app — there's no way to verify it, by design.
