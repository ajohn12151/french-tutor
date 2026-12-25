"use client";

import { activePack, getProfile } from "@/lib/store";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getSpeech, waitForVoices } from "@/lib/speech";
import { getPack } from "@/lib/languages";
import { addCard } from "@/lib/srs";
import { minimalPairs, whichWordHeard, type MinimalPair } from "@/lib/pairs";
import { logRound } from "@/lib/xp";
import { closerOf } from "@/lib/speech/match";
import { BackButton, Bar, Confetti } from "@/app/Lesson";
import Echo, { type Mood } from "@/app/Echo";
import { Check, Close, Mic, Speaker } from "@/app/icons";

/** BCP-47 tag of the active language, read at call time (the DB loads after import). */
const lang = () => activePack().bcp47;
const ROUND = 10;

type Side = "a" | "b";

/**
 * Minimal pairs, two steps per pair:
 *  1. Hear: one word is played, you pick which. Trains the ear to separate the sounds.
 *  2. Say: you say the target and the recognizer reports which word it heard.
 *     That's a proxy for pronunciation, not a phoneme score (see README).
 * Any miss becomes a phoneme flashcard so it comes back in Review.
 * Runs entirely in the browser; no API key needed.
 */
export default function PairsDrill() {
  const profile = useMemo(() => getProfile(), []);
  const [roundNo, setRoundNo] = useState(0);
  const round = useMemo(
    () => shuffle(minimalPairs(getPack(profile.lang))).slice(0, ROUND),
    // a new shuffle each round
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile.lang, roundNo],
  );

  const [index, setIndex] = useState(0);
  const [played, setPlayed] = useState<Side>(() => randomSide());
  const [picked, setPicked] = useState<Side | null>(null);
  const [heard, setHeard] = useState<{ text: string; side: Side | null } | null>(null);
  const [busy, setBusy] = useState<"playing" | "listening" | null>(null);
  const [score, setScore] = useState({ ear: 0, mouth: 0, said: 0 });
  const [error, setError] = useState<string | null>(null);
  const [pops, setPops] = useState(0);
  const startedAt = useRef(Date.now());
  /** Questions already scored: retries and going back are practice, scored once. */
  const earScored = useRef(new Set<number>());
  const saidScored = useRef(new Set<number>());

  const pair = round[index];
  const speech = getSpeech();
  const finished = index >= round.length;

  useEffect(() => {
    void waitForVoices();
    return () => speech.cancel();
  }, [speech]);

  // Log the round once when it ends, so it earns XP and keeps the streak going.
  useEffect(() => {
    if (finished && round.length > 0) {
      logRound(profile.lang, "pairs", score.ear, round.length, (Date.now() - startedAt.current) / 1000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  async function play(word: string) {
    setBusy("playing");
    try {
      await speech.speak(word, { lang: lang(), rate: 0.85 });
    } finally {
      setBusy(null);
    }
  }

  function pick(side: Side) {
    setPicked(side);
    const first = !earScored.current.has(index);
    earScored.current.add(index);
    if (side === played) {
      if (first) setScore((s) => ({ ...s, ear: s.ear + 1 }));
      setPops((n) => n + 1);
    } else saveMiss(pair, played, profile.lang);
  }

  async function say() {
    setError(null);
    setBusy("listening");
    try {
      // A short pause ends it. Not the instant a word shows up: in plein/pleine
      // or an/âne the shorter word appears first while you're still saying the longer one.
      const t = await speech.listen({ lang: lang(), silenceTimeoutMs: 900 });
      const guesses = [t.text, ...(t.alternatives ?? [])];
      // Exact word first (in any of the recognizer's guesses), then the nearer-sounding one.
      const side =
        guesses.map((g) => whichWordHeard(g, pair)).find(Boolean) ?? closerOf(guesses, pair.a.word, pair.b.word, lang());
      setHeard({ text: t.text, side });
      const ok = side === played;
      if (!saidScored.current.has(index)) {
        saidScored.current.add(index);
        setScore((s) => ({ ...s, said: s.said + 1, mouth: s.mouth + (ok ? 1 : 0) }));
      }
      if (!ok) saveMiss(pair, played, profile.lang);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function next() {
    speech.cancel();
    setIndex((i) => i + 1);
    setPlayed(randomSide());
    setPicked(null);
    setHeard(null);
    setError(null);
  }

  /** Same pair, a fresh random word: listen and pick again. */
  function retry() {
    speech.cancel();
    setPlayed(randomSide());
    setPicked(null);
    setHeard(null);
    setError(null);
  }

  function back() {
    speech.cancel();
    setIndex((i) => Math.max(0, i - 1));
    setPlayed(randomSide());
    setPicked(null);
    setHeard(null);
    setError(null);
  }

  function again() {
    earScored.current.clear();
    saidScored.current.clear();
    setRoundNo((n) => n + 1);
    setIndex(0);
    setScore({ ear: 0, mouth: 0, said: 0 });
    startedAt.current = Date.now();
  }

  if (round.length === 0) {
    return (
      <Bar progress={0}>
        <p className="lede">This language pack has no sound pairs yet.</p>
      </Bar>
    );
  }

  if (finished) {
    const xp = 5 + 2 * score.ear;
    return (
      <div className="celebrate">
        <Confetti />
        <Echo mood="happy" />
        <h2>Round complete!</h2>
        <p>
          {score.ear === round.length
            ? "A perfect ear. Every pair, right."
            : "Misses went to Review as cards, so they'll come back."}
        </p>
        <div className="tiles">
          <div className="tile">
            <b>XP</b>
            <span>+{xp}</span>
          </div>
          <div className="tile" style={{ "--c": "var(--mint)" } as React.CSSProperties}>
            <b>Ear</b>
            <span>
              {score.ear}/{round.length}
            </span>
          </div>
          <div className="tile" style={{ "--c": "var(--violet)" } as React.CSSProperties}>
            <b>Voice</b>
            <span>{score.said ? `${score.mouth}/${score.said}` : "–"}</span>
          </div>
        </div>
        <div className="spacer" />
        <button className="primary" onClick={again}>
          Another round
        </button>
        <Link href="/" style={{ display: "block", marginTop: 10 }}>
          <button className="ghost" style={{ width: "100%" }}>
            Back to the path
          </button>
        </Link>
      </div>
    );
  }

  const target = pair[played];
  const right = picked !== null && picked === played;
  const mood: Mood =
    busy === "playing" ? "speaking" : busy === "listening" ? "listening" : picked === null ? "idle" : right ? "happy" : "sad";

  return (
    <Bar progress={(index + (picked ? 1 : 0)) / round.length} count={`${index + 1}/${round.length}`}>
      {pops > 0 && right && (
        <div key={pops} className="xp-pop" aria-hidden="true">
          +2 XP
        </div>
      )}

      <div className="prompt">
        <Echo mood={mood} />
        <div>
          <h2>Which word do you hear?</h2>
          <p className="meta">{pair.label}</p>
        </div>
      </div>

      <button
        className="go listen"
        style={{ width: "100%" }}
        onClick={() => play(target.word)}
        disabled={busy !== null}
      >
        <Speaker /> {busy === "playing" ? "Playing…" : picked ? "Play it again" : "Play the word"}
      </button>

      <div className="choices">
        {(["a", "b"] as const).map((side) => (
          <button
            key={side}
            lang={lang()}
            className={picked === null ? "" : side === played ? "right" : side === picked ? "missed" : ""}
            disabled={picked !== null}
            onClick={() => pick(side)}
          >
            {pair[side].word}
            {pair[side].gloss && <small>{pair[side].gloss}</small>}
          </button>
        ))}
      </div>

      {picked !== null && (
        <div className={`sheet ${right ? "good" : "bad"}`} role="status">
          <h3>
            {right ? <Check /> : <Close />} {right ? "Nice ear!" : "Not quite"}
          </h3>
          <p>
            {right ? "That was " : "It was "}
            <strong lang={lang()}>{target.word}</strong>
            {target.gloss && ` (${target.gloss})`}.{" "}
            {heard &&
              (heard.side === played
                ? `You said it and the recognizer heard "${heard.text}". Spot on.`
                : `The recognizer heard "${heard.text || "nothing"}"${
                    heard.side ? `, which is ${pair[heard.side].word}` : ""
                  }.`)}
            {error && ` ${error}`}
          </p>
          <div className="row">
            {speech.canListen && (
              <button className="ghost listen" style={{ flex: 1 }} onClick={busy === "listening" ? () => speech.finish?.() : say} disabled={busy === "playing"}>
                <Mic /> {busy === "listening" ? "Listening… tap when done" : "Say it"}
              </button>
            )}
            <button className={right ? "go" : "wrong"} style={{ flex: 1.4 }} onClick={next}>
              Continue
            </button>
          </div>
          <div className="row">
            <button
              className="quiet"
              style={{ flex: 1, marginTop: 4, color: "inherit" }}
              onClick={() => play(`${pair.a.word}. ${pair.b.word}.`)}
              disabled={busy !== null}
            >
              Hear both
            </button>
            <button className="quiet" style={{ flex: 1, marginTop: 4, color: "inherit" }} onClick={retry} disabled={busy !== null}>
              Try again
            </button>
          </div>
        </div>
      )}
      {index > 0 && <BackButton onClick={back} label="Previous pair" disabled={busy !== null} />}
    </Bar>
  );
}

function saveMiss(pair: MinimalPair, side: Side, lang: string) {
  const t = pair[side];
  const other = pair[side === "a" ? "b" : "a"];
  addCard({
    lang,
    type: "phoneme",
    front: `Say "${t.gloss || t.word}" (not ${other.word})`,
    back: t.word,
    troubleSpot: pair.troubleSpot,
  });
}

function randomSide(): Side {
  return Math.random() < 0.5 ? "a" : "b";
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
