"use client";

import { activePack, getProfile } from "@/lib/store";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getSpeech, waitForVoices } from "@/lib/speech";
import { introduceToday, type CoreWord } from "@/lib/core-vocab";
import { soundsLike } from "@/lib/speech/match";
import { logRound } from "@/lib/xp";
import Echo, { type Mood } from "@/app/Echo";
import { BackButton, Bar, Confetti } from "@/app/Lesson";
import { Check, Close, Mic, Speaker } from "@/app/icons";

const lang = () => activePack().bcp47;

/**
 * Today's new core words: hear each one, see it in a sentence, say it.
 * The words are already cards, so Review brings them back on schedule.
 * Everything here is bundled; no API key needed.
 */
export default function CoreLesson() {
  const profile = useMemo(() => getProfile(), []);
  const progress = useMemo(() => introduceToday(profile.lang), [profile.lang]);
  const words = progress.today;

  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState<"playing" | "listening" | null>(null);
  const [heard, setHeard] = useState<{ text: string; ok: boolean } | null>(null);
  /** Words said correctly, by index: going back and saying one again counts it once. */
  const [said, setSaid] = useState<Set<number>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef(Date.now());

  const speech = getSpeech();
  const word: CoreWord | undefined = words[index];
  const finished = words.length > 0 && index >= words.length;

  useEffect(() => {
    void waitForVoices();
    return () => speech.cancel();
  }, [speech]);

  useEffect(() => {
    if (finished) logRound(profile.lang, "core", words.length, words.length, (Date.now() - startedAt.current) / 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  async function play(text: string, rate = 0.85) {
    setBusy("playing");
    try {
      await speech.speak(text, { lang: lang(), rate });
    } finally {
      setBusy(null);
    }
  }

  async function say() {
    if (!word) return;
    setError(null);
    setBusy("listening");
    try {
      // Done the moment the recognizer shows the word: no waiting for silence.
      const t = await speech.listen({
        lang: lang(),
        silenceTimeoutMs: 1000,
        onPartial: (p) => {
          if (soundsLike(p, word.word, lang())) speech.finish?.();
        },
      });
      const ok = soundsLike([t.text, ...(t.alternatives ?? [])], word.word, lang());
      setHeard({ text: t.text, ok });
      if (ok) setSaid((s) => new Set(s).add(index));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function next() {
    speech.cancel();
    setHeard(null);
    setError(null);
    setIndex((i) => i + 1);
  }

  function back() {
    speech.cancel();
    setHeard(null);
    setError(null);
    setIndex((i) => Math.max(0, i - 1));
  }

  if (words.length === 0) {
    return (
      <Bar progress={1}>
        <div className="celebrate">
          <Echo mood="happy" />
          <h2>{progress.total ? "You've met every core word" : "No core words for this language yet"}</h2>
          <p>
            {progress.total
              ? `All ${progress.total} are in your deck. Keep them fresh in Review.`
              : "This language pack doesn't have a core deck yet."}
          </p>
          <div className="spacer" />
          <Link href="/session/review" style={{ display: "block" }}>
            <button className="primary">Go to Review</button>
          </Link>
        </div>
      </Bar>
    );
  }

  if (finished) {
    return (
      <div className="celebrate">
        <Confetti />
        <Echo mood="happy" />
        <h2>{words.length} new words!</h2>
        <p>
          They&apos;re in Review now and will come back just before you&apos;d forget them. {progress.introduced} of{" "}
          {progress.total} core words met so far.
        </p>
        <div className="tiles">
          <div className="tile">
            <b>XP</b>
            <span>+{5 + 2 * words.length}</span>
          </div>
          <div className="tile" style={{ "--c": "var(--violet)" } as React.CSSProperties}>
            <b>Words</b>
            <span>{progress.introduced}</span>
          </div>
          <div className="tile" style={{ "--c": "var(--mint)" } as React.CSSProperties}>
            <b>Said</b>
            <span>
              {said.size}/{words.length}
            </span>
          </div>
        </div>
        <div className="spacer" />
        <Link href="/session/review" style={{ display: "block" }}>
          <button className="primary">Review them now</button>
        </Link>
        <Link href="/" style={{ display: "block", marginTop: 10 }}>
          <button className="ghost" style={{ width: "100%" }}>
            Back to the path
          </button>
        </Link>
      </div>
    );
  }

  const w = word!;
  const mood: Mood =
    busy === "playing" ? "speaking" : busy === "listening" ? "listening" : heard ? (heard.ok ? "happy" : "sad") : "idle";

  return (
    <Bar progress={(index + (heard?.ok ? 1 : 0)) / words.length} count={`${index + 1}/${words.length}`}>
      <div className="prompt">
        <Echo mood={mood} />
        <div>
          <h2>New word</h2>
          <p className="meta">Hear it, then say it</p>
        </div>
      </div>

      <div className="wordcard">
        <span className="said" lang={lang()}>
          {w.word}
        </span>
        <span className="gloss">{w.gloss}</span>
        <p className="example" lang={lang()}>
          {w.example}
        </p>
        <p className="meta">{w.exampleEn}</p>
      </div>

      <div className="row">
        <button className="go listen" style={{ flex: 1 }} onClick={() => play(w.word)} disabled={busy !== null}>
          <Speaker /> Word
        </button>
        <button
          className="ghost listen"
          style={{ flex: 1 }}
          onClick={() => play(w.example, 0.9)}
          disabled={busy !== null}
        >
          <Speaker /> Sentence
        </button>
      </div>

      {heard || error ? (
        <div className={`sheet ${heard?.ok ? "good" : "bad"}`} role="status">
          <h3>
            {heard?.ok ? <Check /> : <Close />} {heard?.ok ? "Nailed it!" : error ? "Mic problem" : "Not quite"}
          </h3>
          <p>
            {error ??
              (heard!.ok
                ? `The recognizer heard "${heard!.text}".`
                : `The recognizer heard "${heard!.text || "nothing"}". Listen once more and try again.`)}
          </p>
          <div className="row">
            {speech.canListen && (
              <button className="ghost listen" style={{ flex: 1 }} onClick={busy === "listening" ? () => speech.finish?.() : say} disabled={busy === "playing"}>
                <Mic /> {busy === "listening" ? "Listening… tap when done" : "Again"}
              </button>
            )}
            <button className={heard?.ok ? "go" : "wrong"} style={{ flex: 1.4 }} onClick={next}>
              Continue
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          {speech.canListen && (
            <button
              className="primary listen"
              onClick={busy === "listening" ? () => speech.finish?.() : say}
              disabled={busy === "playing"}
            >
              <Mic /> {busy === "listening" ? "Listening… tap when done" : "Say it"}
            </button>
          )}
          <button className="quiet" onClick={next}>
            {speech.canListen ? "Skip saying it" : "Next word"}
          </button>
        </div>
      )}
      {index > 0 && <BackButton onClick={back} label="Previous word" disabled={busy !== null} />}
    </Bar>
  );
}
