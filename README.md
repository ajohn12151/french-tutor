# French

A personal, speaking-first French tutor. Single user, runs on your machine, data stays in a local
SQLite file.

The premise: conversational ability comes from **hours of intelligible speaking practice with
targeted correction**. Everything here exists to make those hours denser, not to pretend you need
fewer of them.

---

## Setup

### 1. Get an Anthropic API key

1. Go to <https://console.anthropic.com/settings/keys>
2. Sign up or log in
3. **Billing → add a payment method.** There's no usable free tier for the API.
4. **API keys → Create key** → copy it

Expect a few dollars a month at ~30 min/day. The stable part of the tutor's prompt is cached, so
you're mostly paying for your own words and the tutor's replies.

### 2. Configure

```bash
cp .env.local.example .env.local
# paste your key into .env.local
npm run check-key      # confirms the key works and prints a French greeting
```

### 3. Run

```bash
npm run db:init         # creates tutor.db (idempotent)
npm run fetch-frequency # downloads the spoken-French frequency list (once)
npm run dev             # http://localhost:3000
```

Open it in **Chrome, Edge, or Safari 14.5+**. Firefox has speech recognition disabled by default and
won't work.

First run: take the placement. Five spoken minutes, and it stops the tutor guessing at your level.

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
scores, and if it shows real comprehension (not starting from zero), it credits you straight past the
Immersion gate below. Re-take it whenever you think it's stale.

**Immersion** — comprehension before production. Watch or listen to native-level content *outside*
the app, then log the minutes and how much you understood. Build the frequency-core deck (the first
~1,000 words, highest frequency first) and drill it in Review. Talk stays locked until the core deck
is mostly mastered and enough immersion is logged — the app never asks you to speak above what you
can actually understand yet, because doing so is how mistakes get rehearsed into habits.

**Talk** — the core, once unlocked. A task-based scenario at roughly your level, with a goal you have
to actually accomplish. Mic stays open: you speak, it replies, no button-tapping. Works while walking.
The tutor corrects almost nothing in the moment — it recasts naturally and saves the real corrections
for the review pass, because interrupting flow to fix agreement teaches you to be afraid of speaking.

**Review** — when you end a session, it reads back over what you said and pulls out what's worth
drilling: errors, things you *avoided* saying, words you reached for and missed. Those become
flashcards you answer **out loud**, scheduled with FSRS-6 so they return right before you'd forget.

**Shadow** — sentences from your own conversations, played back so you can speak *along with* them,
not after. Trains rhythm and intonation. (The evidence for shadowing is specifically about prosody
and overall comprehensibility, not individual sounds — so that's what it claims to do.)

**Decode** — the same sentences at real conversational speed, with the *ne* dropped and the vowels
swallowed (*chais pas*, *t'as*, *y'a*). This is the gap between the French you can read and the
French people actually speak.

The review step is the point. Talking to a chatbot in French is easy to arrange and doesn't reliably
teach; the correction-and-retention loop is what makes practice compound.

---

## Why it's built this way

| Decision | Reason |
|---|---|
| Talk is **gated on comprehension**, not open from day one | You never speak above what you understand — speaking before the model exists fossilizes mistakes into habits. The gate is the frequency-core deck plus logged immersion hours, or a placement that already shows real comprehension. |
| Once unlocked, every Talk session forces you to **speak** | Comprehension alone still leaves a production gap; the skill of producing under time pressure has to be trained directly, not just recognized. |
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
npm run check-key       # verify your API key works
npm run db:init         # create/upgrade tutor.db
npm run fetch-frequency # (re)download the spoken frequency list (add `-- es|zh|hi` for other languages)
npm run test            # unit tests for scheduling, grading, and coverage
npm run typecheck       # tsc --noEmit
npm run build           # production build
```

Your data is one file: `tutor.db`. Back it up by copying it.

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
  review/[sessionId]/          post-session report
  api/chat/                    streaming tutor turns
  api/analyze/                 repair pass -> findings -> cards
  api/placement/               placement scoring
  api/review/                  due queue + grading
  api/drill/                   shadow + fast-speech material
  api/session/                 session lifecycle + scenario choice + Talk gate check
  api/immersion/                log/read immersion minutes + gate status
  api/core-vocab/                build/top up the frequency-core deck
lib/
  anthropic.ts                 client, cached prompt prefix, effort presets
  db.ts                        schema + connection (node:sqlite, no native build)
  store.ts                     typed row access
  srs.ts                       ts-fsrs wrapper + spoken-answer grading + core-deck mastery
  core-vocab.ts                  frequency-core flashcards (gloss + example), generated via Claude
  gate.ts                        whether Talk is unlocked yet
  frequency.ts                  server-side frequency list + coverage
  useVoiceLoop.ts              shared turn-taking loop
  speech/                      SpeechProvider seam + browser implementation
  languages/                   LanguagePack seam + French pack
data/                          downloaded frequency list
scripts/                       setup and test scripts
tutor.db                       your data (gitignored)
```

### The two seams

**Speech.** Everything audio goes through `SpeechProvider` (`lib/speech/types.ts`). The browser
implementation is free and works today; its French voice is noticeably synthetic. Swapping in
ElevenLabs is a new file implementing that interface plus one line in `lib/speech/index.ts` — no app
logic changes. Worth doing once you're using this daily, because the app's voice *is* your listening
input.

**Language.** Everything French-specific is in `lib/languages/fr.ts`. Adding Spanish is writing
`es.ts` and one line in the registry. Chinese and Hindi also need the pack's `scriptSupport` field
(pinyin + tone drills; Devanagari + transliteration).

---

## Known limits

- **Speech recognition needs a network connection.** Chrome and Safari both process it server-side.
  No offline practice.
- **No real pronunciation scoring.** The browser returns text, not phoneme scores. The app infers
  pronunciation problems from what the recognizer *heard* — if you say *tu* and it transcribes
  *tout*, that's a genuine /y/–/u/ signal. It's a decent proxy, not measurement. Phoneme-level
  scoring would mean adding Azure Pronunciation Assessment (it supports fr-FR at phoneme level;
  its prosody and content scores are en-US only).
- **`node:sqlite` is flagged experimental by Node.** Chosen over `better-sqlite3` to avoid a native
  compile on Windows. Fine for a personal app on a pinned Node version.
- **The frequency list is downloaded, not generated.** `npm run fetch-frequency` pulls
  hermitdave/FrequencyWords (MIT, OpenSubtitles 2018 French) — film dialogue, which is the right
  corpus, since the ~94% coverage figure applies to *spoken* language. It was not model-generated
  on purpose: an invented frequency ordering would look plausible and quietly invalidate the whole
  "first 1,000 words" premise.
- **Skill scores move slowly by design.** Each analysed session shifts them 30% toward the new
  observation rather than replacing them, so one bad day doesn't tank your level and one good one
  doesn't promote you.

## Not yet built

- Spanish, Chinese, Hindi packs (the seam is there; the content isn't). Chinese next, then Hindi,
  then Spanish. `fetch-frequency.mjs` already takes a language code, but only French has a
  hand-curated function-word list — the others treat every word as a content word for now.
- ElevenLabs voice (interface is there; the implementation isn't)
- Isolated phoneme drills for individual trouble spots — currently they're tracked and reported on
  the progress screen, and surface through conversation corrections, but there's no dedicated
  minimal-pair exercise yet
- The Immersion gate's thresholds (`lib/gate.ts`'s `GATE_CONFIG`) are reasonable defaults, not tuned
  numbers — expect to adjust `coreFractionRequired` and `minImmersionMinutes` once it's clear where
  the gate should actually sit.
- Immersion comprehension is self-reported (minutes + a too-easy/just-right/too-hard bucket) because
  the content is watched outside the app — there's no way to verify it, by design.
