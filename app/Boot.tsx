"use client";

import { useEffect, useState } from "react";
import { initDb } from "@/lib/db";
import { getApiKey } from "@/lib/anthropic";
import KeySetup from "./KeySetup";

const BROWSE_FLAG = "tutor.browseWithoutKey";

/**
 * Everything runs in the browser, so nothing renders until the local database
 * has loaded. First visit without a key shows the setup screen, which a
 * visitor can skip to look around (anything that calls Claude then asks for a key).
 */
export default function Boot({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [needsKey, setNeedsKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const onProblem = (e: Event) => setProblem((e as CustomEvent<string>).detail);
    window.addEventListener("tutor-db-problem", onProblem);
    return () => window.removeEventListener("tutor-db-problem", onProblem);
  }, []);

  useEffect(() => {
    initDb()
      .then(() => {
        setNeedsKey(!getApiKey() && !sessionStorage.getItem(BROWSE_FLAG));
        setReady(true);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  if (error) return <div className="banner error">Couldn&apos;t open local storage: {error}</div>;
  if (!ready) return <p className="status">Loading…</p>;

  if (needsKey) {
    return (
      <>
        <div className="masthead">
          <h1>French</h1>
        </div>
        <p className="lede">
          A speaking-first French tutor. You talk, it talks back, and afterwards it turns your mistakes into
          spoken flashcards. It runs on your own Claude API key.
        </p>
        <KeySetup onDone={() => setNeedsKey(false)} />
        <button
          className="ghost"
          style={{ width: "100%", marginTop: 10 }}
          onClick={() => {
            sessionStorage.setItem(BROWSE_FLAG, "1");
            setNeedsKey(false);
          }}
        >
          Look around without a key
        </button>
      </>
    );
  }

  return (
    <>
      {problem && <div className="banner error">{problem}</div>}
      {children}
    </>
  );
}
