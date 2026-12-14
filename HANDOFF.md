# Handoff

State of the app as of 2026-12-14. This note is for the next session working on it.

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

## Untested: Talk on iPhone

Commit `6248a09`. It is live but hasn't been tried on a real iPhone. Alan said Talk "wasn't working that well". He hasn't said what failed yet.

The commit fixes what most likely went wrong:

- **One AudioContext for the whole page.** iPhone only starts audio from a tap. Before, each answer made its own, so after the first turn the mic heard nothing.
- **Any tap unlocks audio** (`unlockAudio` in `lib/speech/browser.ts`, attached in `app/Boot.tsx`).
- **Silent-switch fix.** Safari's audio session is set to `playback`, so the silent switch shouldn't mute the tutor (iOS 17+).
- **Paused mic.** If the browser still keeps the mic paused, the turn ends after 3 s with "Tap the mic to keep going".

Still open:

- **Talk on iPhone.** Ask Alan which of these still happens:
  - the mic stops hearing him;
  - he can't hear the tutor;
  - it gets his words wrong;
  - it's too slow;
  - the replies are bad.
- **Silent tutor if the silent-switch fix isn't enough.** The tutor's replies aren't pre-recorded, and his iPhone has no French voice. A voice that runs in the browser (Piper on WASM) would fix that.
- **Say it on iPhone.** Whether it works after the whisper-tiny fix (`edcdf6e`) isn't confirmed either.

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
- **Testing on his iPhone:** Talk and Say it. He uses Safari on iPhone and also a laptop.
- **Supabase:** his project URL and anon key, after he runs `supabase/schema.sql` and sets the Site URL and redirect URLs. Then get his OK before adding them to Vercel and redeploying.

## Rules

- Commit only as Alan John (the global git config), with no Claude attribution lines.
- Keep secrets and personal learning data out of git. `*.db*` is gitignored. `.env.local.example` is excluded through `.git/info/exclude`.
- Before handing off, run `npm test`, `npx tsc --noEmit` and `next build`.
