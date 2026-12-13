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

## Out of scope (still in README "Not yet built")

Spanish/Chinese/Hindi packs, ElevenLabs voice, tuning the gate thresholds.
