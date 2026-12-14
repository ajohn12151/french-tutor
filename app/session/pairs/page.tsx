"use client";

import { activePack } from "@/lib/store";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getSpeech, waitForVoices } from "@/lib/speech";
import { getPack } from "@/lib/languages";
import { getProfile } from "@/lib/store";
import { addCard } from "@/lib/srs";
import { minimalPairs, whichWordHeard, type MinimalPair } from "@/lib/pairs";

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
  const round = useMemo(() => shuffle(minimalPairs(getPack(profile.lang))).slice(0, ROUND), [profile.lang]);

  const [index, setIndex] = useState(0);
  const [played, setPlayed] = useState<Side>(() => randomSide());
  const [picked, setPicked] = useState<Side | null>(null);
  const [heard, setHeard] = useState<{ text: string; side: Side | null } | null>(null);
  const [busy, setBusy] = useState<"playing" | "listening" | null>(null);
  const [score, setScore] = useState({ ear: 0, mouth: 0, said: 0 });
  const [error, setError] = useState<string | null>(null);

  const pair = round[index];
  const speech = getSpeech();

  useEffect(() => {
    void waitForVoices();
    return () => speech.cancel();
  }, [speech]);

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
    if (side === played) setScore((s) => ({ ...s, ear: s.ear + 1 }));
    else saveMiss(pair, played, profile.lang);
  }

  async function say() {
    setError(null);
    setBusy("listening");
    try {
      const t = await speech.listen({ lang: lang(), silenceTimeoutMs: 1500 });
      const side = whichWordHeard(t.text, pair);
      setHeard({ text: t.text, side });
      const ok = side === played;
      setScore((s) => ({ ...s, said: s.said + 1, mouth: s.mouth + (ok ? 1 : 0) }));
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

  if (index >= round.length) {
    return (
      <Shell>
        <div className="card">
          <h2>Done: {round.length} pairs</h2>
          <p>
            Heard correctly {score.ear}/{round.length}
            {score.said > 0 && ` · said so the recognizer heard the right word ${score.mouth}/${score.said}`}. Misses
            were added to Review as phoneme cards.
          </p>
        </div>
        <button className="primary" onClick={() => {
            setIndex(0);
            setScore({ ear: 0, mouth: 0, said: 0 });
          }}
          style={{ marginBottom: 10 }}>
          Another round
        </button>
        <Link href="/">
          <button className="ghost" style={{ width: "100%" }}>
            Back
          </button>
        </Link>
      </Shell>
    );
  }

  const target = pair[played];

  return (
    <Shell meta={`${index + 1} / ${round.length}`}>
      <div className="card">
        <h2>{pair.label}</h2>
        <p>
          {pair.a.word} <span className="meta">({pair.a.gloss})</span> vs {pair.b.word}
          {pair.b.gloss && <span className="meta"> ({pair.b.gloss})</span>}
        </p>
      </div>

      <button
        className="primary"
        onClick={() => play(target.word)}
        disabled={busy !== null || !speech.canSpeak}
        style={{ marginBottom: 12 }}
      >
        {busy === "playing" ? "Playing…" : "1. Play: which one is it?"}
      </button>

      <div className="row" style={{ gap: 10 }}>
        {(["a", "b"] as const).map((side) => (
          <button
            key={side}
            style={{
              flex: 1,
              fontSize: 24,
              fontFamily: "var(--serif)",
              opacity: 1,
              borderColor:
                picked === null ? undefined : side === played ? "var(--learner)" : side === picked ? "var(--danger)" : undefined,
            }}
            disabled={picked !== null}
            onClick={() => pick(side)}
          >
            {pair[side].word}
          </button>
        ))}
      </div>

      {picked !== null && (
        <>
          <div className={`banner ${picked === played ? "ok" : "error"}`} style={{ marginTop: 14 }}>
            {picked === played ? "Right: " : "Not quite. It was "}
            <strong>{target.word}</strong>
            {target.gloss && ` (${target.gloss})`}.{" "}
            <button
              className="ghost"
              style={{ minHeight: 32, padding: "0 10px", marginLeft: 6 }}
              onClick={() => play(`${pair.a.word}. ${pair.b.word}.`)}
              disabled={busy !== null}
            >
              Hear both
            </button>
          </div>

          {speech.canListen ? (
            <button className="primary" onClick={say} disabled={busy !== null} style={{ marginTop: 6 }}>
              {busy === "listening" ? "Listening…" : `2. Now say "${target.word}"`}
            </button>
          ) : (
            <p className="meta">This browser can&apos;t do speech recognition, so the speaking step is skipped.</p>
          )}

          {heard && (
            <div className={`banner ${heard.side === played ? "ok" : "error"}`} style={{ marginTop: 14 }}>
              The recognizer heard &ldquo;{heard.text || "nothing"}&rdquo;.{" "}
              {heard.side === played
                ? "That's the right word."
                : heard.side
                  ? `That's ${pair[heard.side].word}, the other word of the pair.`
                  : "Neither word; try once more or move on."}
            </div>
          )}
          {error && <div className="banner error">{error}</div>}

          <button className="ghost" style={{ width: "100%", marginTop: 12 }} onClick={next}>
            Next pair
          </button>
        </>
      )}
    </Shell>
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

function Shell({ meta, children }: { meta?: string; children: React.ReactNode }) {
  return (
    <>
      <div className="masthead">
        <h1>
          <Link href="/" style={{ color: "var(--text)" }}>
            ← Sound pairs
          </Link>
        </h1>
        {meta && <span className="level">{meta}</span>}
      </div>
      {children}
    </>
  );
}
