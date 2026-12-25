"use client";

import { activePack } from "@/lib/store";
import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useRef, useState, use } from "react";
import Link from "next/link";
import { BackButton, Bar, VoiceCheck } from "@/app/Lesson";
import Echo from "@/app/Echo";
import { Speaker } from "@/app/icons";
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
    async (text: string, at?: number) => {
      setPlaying(true);
      try {
        await getSpeech().speak(text, { lang: lang(), rate: at ?? rate });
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

  if (loading) return <Shell mode={mode}><p className="status">Writing your lines…</p></Shell>;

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
          <p>{note ?? "Have a conversation first. These drills use your own sessions."}</p>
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
          <h2>Done: {lines.length} lines</h2>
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

  const slower = () => setRate((r) => Math.max(0.6, +(r - 0.15).toFixed(2)));
  const faster = () => setRate((r) => Math.min(1.6, +(r + 0.15).toFixed(2)));

  return (
    <Shell mode={mode} progress={index / lines.length} count={`${index + 1}/${lines.length}`}>
      <div className="prompt">
        <Echo mood={playing ? "speaking" : "idle"} />
        <div>
          <h2>{isShadow ? "Speak along with it" : "What did they say?"}</h2>
          <p className="meta">
            {isShadow
              ? "Talk over the audio, matching its rhythm and melody. Don't wait for it to finish."
              : "Natural speed, the way people really talk. Listen twice before you look."}
          </p>
        </div>
      </div>

      {isShadow ? (
        <>
          <div className="wordcard">
            <p className="example" lang={lang()}>
              {line!.careful}
            </p>
            {line!.gloss && <p className="meta">{line!.gloss}</p>}
          </div>
          <button className="go listen" style={{ width: "100%" }} onClick={() => play(line!.careful)} disabled={playing}>
            <Speaker /> {playing ? "Playing…" : "Play and speak along"}
          </button>
        </>
      ) : (
        <>
          <div className="wordcard">
            {revealed ? (
              <>
                <p className="example fast" lang={lang()}>
                  {line!.fast}
                </p>
                <p className="meta">Written out: <span lang={lang()}>{line!.careful}</span></p>
                {line!.gloss && <p className="meta">{line!.gloss}</p>}
                {line!.whatChanged && <p className="meta small">What changed: {line!.whatChanged}</p>}
              </>
            ) : (
              <p className="hidden-line" aria-label="Hidden until you reveal it">
                Listen first
              </p>
            )}
          </div>
          <div className="row">
            <button className="go listen" style={{ flex: 1 }} onClick={() => play(line!.fast)} disabled={playing}>
              <Speaker /> {playing ? "Playing…" : "Play"}
            </button>
            {revealed ? (
              <button className="ghost listen" style={{ flex: 1 }} onClick={() => play(line!.careful, 0.9)} disabled={playing}>
                <Speaker /> Slowly
              </button>
            ) : (
              <button className="ghost" style={{ flex: 1 }} onClick={() => setRevealed(true)}>
                Show me
              </button>
            )}
          </div>
        </>
      )}

      <div className="speed" role="group" aria-label="Playback speed">
        <button className="quiet" onClick={slower} aria-label="Slower">
          −
        </button>
        <span>{rate.toFixed(2)}×</span>
        <button className="quiet" onClick={faster} aria-label="Faster">
          +
        </button>
      </div>

      <button className="primary" style={{ marginTop: 8 }} onClick={next}>
        Next line
      </button>
      {index > 0 && <BackButton onClick={back} label="Previous line" />}
    </Shell>
  );
}

function Shell({
  mode,
  progress = 0,
  count,
  children,
}: {
  mode: string;
  progress?: number;
  count?: string;
  children: React.ReactNode;
}) {
  return (
    <Bar progress={progress} count={count}>
      <h1 className="sr-only">{mode === "shadow" ? "Shadow" : "Decode"}</h1>
      <VoiceCheck />
      {children}
    </Bar>
  );
}
