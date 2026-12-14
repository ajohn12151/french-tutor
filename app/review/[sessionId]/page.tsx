"use client";

import { activePack } from "@/lib/store";
import { apiFetch } from "@/lib/api";
import { useEffect, useState, use } from "react";
import Link from "next/link";

interface Finding {
  kind: string;
  learnerSaid: string | null;
  target: string;
  explanation: string;
  troubleSpot: string | null;
}

interface Result {
  summary: string;
  taskCompleted?: boolean;
  cefrObserved?: string;
  findings: Finding[];
  cardsCreated?: number;
  alreadyAnalyzed?: boolean;
  error?: string;
}

const KIND_LABEL: Record<string, string> = {
  gender: "Gender",
  conjugation: "Conjugation",
  word_order: "Word order",
  vocab_gap: "Vocabulary gap",
  pronunciation: "Pronunciation",
  avoidance: "You avoided this",
  register: "Register",
};

export default function SessionReview({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = use(params);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: Number(sessionId) }),
        });
        const data = (await res.json()) as Result;
        if (cancelled) return;
        if (!res.ok || data.error) throw new Error(data.error ?? "Analysis failed.");
        setResult(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Analysis failed.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return (
    <>
      <div className="masthead">
        <h1>
          <Link href="/" style={{ color: "var(--text)" }}>
            ← {activePack().name}
          </Link>
        </h1>
        <span className="level">Session #{sessionId}</span>
      </div>

      {error && <div className="banner error">{error}</div>}

      {!result && !error && (
        <div className="card">
          <h2>Looking over what you said…</h2>
          <p>This takes a few seconds. It runs once per session.</p>
        </div>
      )}

      {result && (
        <>
          <div className="card">
            <h2>
              {result.taskCompleted === true
                ? "Task completed"
                : result.taskCompleted === false
                  ? "Task not completed"
                  : "Summary"}
              {result.cefrObserved ? ` · sounded like ${result.cefrObserved}` : ""}
            </h2>
            <p style={{ color: "var(--text)", fontSize: 15 }}>{result.summary}</p>
          </div>

          {result.findings.length === 0 ? (
            <div className="card">
              <h2>Nothing to drill</h2>
              <p>No mistakes worth turning into cards. Either that went well or it was too easy.</p>
            </div>
          ) : (
            <>
              <div className="card">
                <h2>
                  {result.findings.length} thing{result.findings.length === 1 ? "" : "s"} to work on
                </h2>
                <p>
                  {result.alreadyAnalyzed
                    ? "Already added to your review queue."
                    : `Added ${result.cardsCreated ?? result.findings.length} cards to your review queue.`}
                </p>
              </div>

              {result.findings.map((f, i) => (
                <div className="card" key={i}>
                  <h2 style={{ color: "var(--warn)" }}>{KIND_LABEL[f.kind] ?? f.kind}</h2>
                  {f.learnerSaid && (
                    <p style={{ textDecoration: "line-through", opacity: 0.7 }}>{f.learnerSaid}</p>
                  )}
                  <p style={{ color: "var(--learner)", fontSize: 17, margin: "4px 0 8px" }}>
                    {f.target}
                  </p>
                  <p>{f.explanation}</p>
                </div>
              ))}
            </>
          )}

          <div className="row" style={{ marginTop: 6 }}>
            <Link href="/session/review" style={{ flex: 1 }}>
              <button className="primary">Drill these now</button>
            </Link>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <Link href="/session/conversation" style={{ flex: 1 }}>
              <button className="ghost" style={{ width: "100%" }}>
                Another conversation
              </button>
            </Link>
          </div>
        </>
      )}
    </>
  );
}
