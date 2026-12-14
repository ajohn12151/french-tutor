"use client";

import { activePack } from "@/lib/store";
import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useRef, useState, use } from "react";
import Link from "next/link";
import { BackButton, VoiceCheck } from "@/app/Lesson";
import { getSpeech, waitForVoices } from "@/lib/speech";

/** BCP-47 tag of the active language, read at call time (the DB loads after import). */
const lang = () => activePack().bcp47;

interface Line {
  careful: string;
  fast: string;
  gloss: string;
  whatChanged: string;
}

/**
 * Two drills sharing one screen.
 *
 * shadow — you speak ALONG WITH the audio, not after it. That's what trains
 *   rhythm and intonation; repeating afterwards is a different (weaker) exercise.
 *   The research support here is specifically for prosody and overall
 *   comprehensibility, not for individual sounds, so the UI sells it that way.
 *
 * decode — the same sentence at natural contracted speed, revealed only after
 *   you've tried to parse it. Trains the gap between classroom French and the
 *   French people actually speak.
 */
export default function DrillPage({ params }: { params: Promise<{ mode: string }> }) {
  const { mode } = use(params);
  const isShadow = mode === "shadow";

  const [lines, setLines] = useState<Line[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(isShadow ? 0.9 : 1.25);

  const cancelledRef = useRef(false);
  const line = lines[index] ?? null;

  useEffect(() => {
    cancelledRef.current = false;
    (async () => {
      await waitForVoices();
      try {
        const res = await apiFetch("/api/drill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: isShadow ? "shadow" : "decode" }),
        });
        const data = (await res.json()) as { lines: Line[]; note?: string; error?: string };
        if (cancelledRef.current) return;
        if (data.error) throw new Error(data.error);
        setLines(data.lines ?? []);
        setNote(data.note ?? null);
      } catch (err) {
        if (!cancelledRef.current) {
          setError(err instanceof Error ? err.message : "Could not load the drill.");
        }
      } finally {
        if (!cancelledRef.current) setLoading(false);
      }
    })();

    return () => {
      cancelledRef.current = true;
      getSpeech().cancel();
    };
  }, [isShadow]);

  const play = useCallback(
    async (text: string) => {
      setPlaying(true);
      try {
        await getSpeech().speak(text, { lang: lang(), rate });
      } finally {
        setPlaying(false);
      }
    },
    [rate],
  );

  const next = useCallback(() => {
    getSpeech().cancel();
    setRevealed(false);
    setIndex((i) => Math.min(i + 1, lines.length));
  }, [lines.length]);

  const back = useCallback(() => {
    getSpeech().cancel();
    setRevealed(false);
    setIndex((i) => Math.max(0, i - 1));
  }, []);

  if (loading) return <Shell mode={mode}>Loading…</Shell>;

  if (error) {
    return (
      <Shell mode={mode}>
        <div className="banner error">{error}</div>
      </Shell>
    );
  }

  if (lines.length === 0) {
    return (
      <Shell mode={mode}>
        <div className="card">
          <h2>Nothing to drill yet</h2>
          <p>{note ?? "Have a conversation first — these drills use your own sessions."}</p>
        </div>
        <Link href="/session/conversation">
          <button className="primary">Go talk</button>
        </Link>
      </Shell>
    );
  }

  if (index >= lines.length) {
    return (
      <Shell mode={mode}>
        <div className="card">
          <h2>Done — {lines.length} lines</h2>
          <p>
            {isShadow
              ? "Rhythm and intonation are the slowest things to shift. This one rewards showing up daily more than doing it long."
              : `This is the gap between the ${activePack().name} you can read and the ${activePack().name} people actually speak.`}
          </p>
        </div>
        <Link href="/">
          <button className="primary">Back</button>
        </Link>
      </Shell>
    );
  }

  return (
    <Shell mode={mode} meta={`${index + 1} / ${lines.length}`}>
      {isShadow ? (
        <>
          <div className="card">
            <h2>Speak along with it, not after it</h2>
            <p>
              Play it and talk over the top, matching the rhythm and the rises and falls. Don&apos;t
              wait for it to finish. Getting the melody right matters more than getting every sound
              right.
            </p>
          </div>

          <div className="card">
            <p style={{ color: "var(--text)", fontSize: 21, lineHeight: 1.4 }}>{line!.careful}</p>
          </div>

          <button className="primary" onClick={() => play(line!.careful)} disabled={playing}>
            {playing ? "Playing…" : "Play — speak along"}
          </button>
        </>
      ) : (
        <>
          <div className="card">
            <h2>What did they just say?</h2>
            <p>Play it at natural speed. Listen twice before you reveal it.</p>
          </div>

          <button
            className="primary"
            onClick={() => play(line!.fast)}
            disabled={playing}
            style={{ marginBottom: 12 }}
          >
            {playing ? "Playing…" : "Play fast"}
          </button>

          {!revealed ? (
            <button className="ghost" style={{ width: "100%" }} onClick={() => setRevealed(true)}>
              Reveal
            </button>
          ) : (
            <>
              <div className="card">
                <h2>Said like this</h2>
                <p style={{ color: "var(--warn)", fontSize: 19 }}>{line!.fast}</p>
                <h2 style={{ marginTop: 14 }}>Written like this</h2>
                <p style={{ color: "var(--learner)", fontSize: 19 }}>{line!.careful}</p>
                {line!.gloss && <p style={{ marginTop: 10 }}>{line!.gloss}</p>}
                {line!.whatChanged && (
                  <p style={{ marginTop: 6, fontSize: 13 }}>What changed: {line!.whatChanged}</p>
                )}
              </div>
              <button
                className="ghost"
                style={{ width: "100%", marginBottom: 12 }}
                onClick={() => play(line!.careful)}
                disabled={playing}
              >
                Play the careful version
              </button>
              <button className="quiet" style={{ width: "100%", marginBottom: 12 }} onClick={() => setRevealed(false)}>
                Hide it and try again
              </button>
            </>
          )}
        </>
      )}

      <div className="row" style={{ marginTop: 14 }}>
        <span className="meta">Speed {rate.toFixed(2)}×</span>
        <div className="spacer" />
        <button
          className="ghost"
          style={{ minHeight: 40, padding: "0 14px" }}
          onClick={() => setRate((r) => Math.max(0.6, +(r - 0.15).toFixed(2)))}
        >
          Slower
        </button>
        <button
          className="ghost"
          style={{ minHeight: 40, padding: "0 14px" }}
          onClick={() => setRate((r) => Math.min(1.6, +(r + 0.15).toFixed(2)))}
        >
          Faster
        </button>
      </div>

      <button className="ghost" style={{ width: "100%", marginTop: 12 }} onClick={next}>
        Next
      </button>
      {index > 0 && <BackButton onClick={back} label="Previous line" />}
    </Shell>
  );
}

function Shell({
  mode,
  meta,
  children,
}: {
  mode: string;
  meta?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="masthead">
        <h1>
          <Link href="/" style={{ color: "var(--text)" }}>
            ← {mode === "shadow" ? "Shadow" : "Decode"}
          </Link>
        </h1>
        {meta && <span className="level">{meta}</span>}
      </div>
      <VoiceCheck />
      {children}
    </>
  );
}
