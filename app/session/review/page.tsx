"use client";

import { activePack } from "@/lib/store";
import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { VoiceCheck } from "@/app/Lesson";
import { getSpeech, waitForVoices } from "@/lib/speech";

interface Card {
  id: number;
  type: string;
  front: string;
  back: string;
  hint: string | null;
  troubleSpot: string | null;
}

interface Graded {
  rating: number;
  ratingLabel: string;
  intervalDays: number;
}

type Phase = "loading" | "prompting" | "listening" | "grading" | "revealed" | "done" | "error";

/** BCP-47 tag of the active language, read at call time (the DB loads after import). */
const lang = () => activePack().bcp47;

const RATING_COLOR: Record<number, string> = {
  1: "var(--danger)",
  2: "var(--warn)",
  3: "var(--learner)",
  4: "var(--learner)",
};

export default function ReviewPage() {
  const [queue, setQueue] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("loading");
  const [said, setSaid] = useState("");
  const [interim, setInterim] = useState("");
  const [graded, setGraded] = useState<Graded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState(0);

  const sessionIdRef = useRef<number | null>(null);
  const startedAtRef = useRef(Date.now());
  const speakingMsRef = useRef(0);
  const cardStartRef = useRef(0);

  const card = queue[index] ?? null;

  useEffect(() => {
    (async () => {
      await waitForVoices();
      try {
        const res = await apiFetch("/api/review");
        const data = (await res.json()) as { cards: Card[]; sessionId: number | null };
        sessionIdRef.current = data.sessionId;
        setQueue(data.cards);
        setPhase(data.cards.length ? "prompting" : "done");
      } catch {
        setError("Couldn't load your review queue.");
        setPhase("error");
      }
    })();
    return () => getSpeech().cancel();
  }, []);

  /** Prompt in English, then open the mic. You answer out loud, in French. */
  const askCurrent = useCallback(async () => {
    if (!card) return;
    setSaid("");
    setInterim("");
    setGraded(null);
    setPhase("listening");
    cardStartRef.current = Date.now();

    const s = getSpeech();
    try {
      const result = await s.listen({
        lang: lang(),
        onPartial: setInterim,
        silenceTimeoutMs: 2500, // recall is slower than conversation; give it room
      });
      setInterim("");
      speakingMsRef.current += result.durationMs;
      setSaid(result.text);
      await submit(result.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Microphone failed.");
      setPhase("error");
    }
    // `submit` is stable via useCallback below; card is the real dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card]);

  const submit = useCallback(
    async (text: string, manualRating?: number) => {
      if (!card) return;
      setPhase("grading");
      try {
        const res = await apiFetch("/api/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cardId: card.id,
            said: text,
            target: card.back,
            elapsedMs: Date.now() - cardStartRef.current,
            sessionId: sessionIdRef.current,
            manualRating,
          }),
        });
        const data = (await res.json()) as Graded & { error?: string };
        if (data.error) throw new Error(data.error);
        setGraded(data);
        setPhase("revealed");
        // Hear the correct form immediately after your attempt — that adjacency
        // is what makes the correction stick.
        void getSpeech().speak(card.back, { lang: lang() });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Grading failed.");
        setPhase("error");
      }
    },
    [card],
  );

  const next = useCallback(async () => {
    getSpeech().cancel();
    setReviewed((n) => n + 1);
    if (index + 1 >= queue.length) {
      if (sessionIdRef.current) {
        await apiFetch("/api/review", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: sessionIdRef.current,
            durationS: (Date.now() - startedAtRef.current) / 1000,
            speakingS: speakingMsRef.current / 1000,
          }),
        }).catch(() => {});
      }
      setPhase("done");
      return;
    }
    setIndex((i) => i + 1);
    setPhase("prompting");
  }, [index, queue.length]);

  if (phase === "loading") {
    return <Shell title="Review">Loading…</Shell>;
  }

  if (phase === "done") {
    return (
      <Shell title="Review">
        <div className="card">
          <h2>{reviewed > 0 ? `Done — ${reviewed} reviewed` : "Nothing due"}</h2>
          <p>
            {reviewed > 0
              ? "These come back on an FSRS schedule, right before you'd otherwise forget them."
              : "Cards show up here after a conversation gets analysed."}
          </p>
        </div>
        <Link href="/session/conversation">
          <button className="primary">Go talk</button>
        </Link>
      </Shell>
    );
  }

  return (
    <Shell title="Review" meta={`${index + 1} / ${queue.length}`}>
      {error && <div className="banner error">{error}</div>}

      {card && (
        <>
          <div className="card">
            <h2>Say this in {activePack().name}</h2>
            <p style={{ color: "var(--text)", fontSize: 20, marginTop: 6 }}>{card.front}</p>
          </div>

          {phase === "prompting" && (
            <button className="primary" onClick={askCurrent}>
              Tap, then answer out loud
            </button>
          )}

          {phase === "listening" && (
            <div className="card">
              <h2 style={{ color: "var(--learner)" }}>Listening…</h2>
              <p style={{ fontStyle: "italic" }}>{interim || `Say it in ${activePack().name}.`}</p>
            </div>
          )}

          {phase === "grading" && (
            <div className="card">
              <h2>Checking…</h2>
              <p>{said}</p>
            </div>
          )}

          {phase === "revealed" && graded && (
            <>
              <div className="card">
                <h2 style={{ color: RATING_COLOR[graded.rating] }}>
                  {graded.ratingLabel} · back in {graded.intervalDays}d
                </h2>
                {said && <p style={{ marginBottom: 8 }}>You said: {said}</p>}
                <p style={{ color: "var(--learner)", fontSize: 20 }}>{card.back}</p>
                {card.hint && (
                  <p style={{ marginTop: 10, fontSize: 14 }}>{card.hint}</p>
                )}
              </div>

              <div className="row" style={{ marginBottom: 12 }}>
                <span className="meta">Wrong grade?</span>
                <div className="spacer" />
                {[1, 2, 3, 4].map((r) => (
                  <button
                    key={r}
                    className="ghost"
                    style={{ minHeight: 40, padding: "0 12px", fontSize: 13 }}
                    onClick={() => submit(said, r)}
                  >
                    {["Again", "Hard", "Good", "Easy"][r - 1]}
                  </button>
                ))}
              </div>

              <button className="primary" onClick={next}>
                Next
              </button>
            </>
          )}
        </>
      )}
    </Shell>
  );
}

function Shell({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="masthead">
        <h1>
          <Link href="/" style={{ color: "var(--text)" }}>
            ← {title}
          </Link>
        </h1>
        {meta && <span className="level">{meta}</span>}
      </div>
      <VoiceCheck />
      {children}
    </>
  );
}
