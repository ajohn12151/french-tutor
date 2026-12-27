"use client";

import { MotionConfig } from "motion/react";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { initDb } from "@/lib/db";
import { pull, startSync } from "@/lib/sync";
import { unlockAudio } from "@/lib/speech";
import { getApiKey } from "@/lib/anthropic";
import KeySetup from "./KeySetup";
import { preloadVoice } from "@/lib/speech/piper";
import LanguagePicker from "./LanguagePicker";
import Echo from "./Echo";
import { activePack } from "@/lib/store";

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
  const [, rerender] = useState(0);

  // Home Screen app: there's no browser back button, so a swipe in from the
  // left edge goes back a screen (home if there's nowhere to go back to).
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (pathname === "/") return;
    let x0 = 0;
    let y0 = 0;
    let fromEdge = false;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      fromEdge = t.clientX < 28;
      x0 = t.clientX;
      y0 = t.clientY;
    };
    const end = (e: TouchEvent) => {
      if (!fromEdge) return;
      fromEdge = false;
      const t = e.changedTouches[0];
      if (t.clientX - x0 > 80 && Math.abs(t.clientY - y0) < 60) {
        if (window.history.length > 1) router.back();
        else router.push("/");
      }
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchend", end, { passive: true });
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchend", end);
    };
  }, [pathname, router]);

  // Any tap unlocks audio for later automatic playback and listening (iPhone needs this).
  useEffect(() => {
    const unlock = () => unlockAudio();
    document.addEventListener("touchend", unlock, true);
    document.addEventListener("click", unlock, true);
    return () => {
      document.removeEventListener("touchend", unlock, true);
      document.removeEventListener("click", unlock, true);
    };
  }, []);

  useEffect(() => {
    const onProblem = (e: Event) => setProblem((e as CustomEvent<string>).detail);
    window.addEventListener("tutor-db-problem", onProblem);
    return () => window.removeEventListener("tutor-db-problem", onProblem);
  }, []);

  useEffect(() => {
    initDb()
      .then(async () => {
        // Signed in: catch up with other devices before anything renders (offline: carry on).
        await Promise.race([pull(preferAccountProgress).catch(() => false), new Promise((r) => setTimeout(r, 6000))]);
        startSync(() => void pull(preferAccountProgress).then((replaced) => replaced && location.reload()).catch(() => {}));
        setNeedsKey(!getApiKey() && !sessionStorage.getItem(BROWSE_FLAG));
        setReady(true);
        // Echo's voice for unrecorded lines: download it now so it's ready by the first lesson.
        preloadVoice(activePack().bcp47);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  if (error) return <div className="banner error">Couldn&apos;t open local storage: {error}</div>;
  if (!ready) return <p className="status" style={{ marginTop: "40vh" }}>Loading…</p>;

  if (needsKey) {
    return (
      <>
        <section className="welcome">
          <Echo mood="idle" />
          <h1>Learn {activePack().name} by speaking it</h1>
          <p className="lede">
            Talk with Echo, your tutor. Afterwards your mistakes become flashcards you answer out loud.
          </p>
          <LanguagePicker onChange={() => rerender((n) => n + 1)} />
        </section>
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
      {/* motion follows the phone's Reduce Motion setting */}
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </>
  );
}

function preferAccountProgress(): boolean {
  return confirm(
    "Your account has progress saved from another device, and this device has its own.\n\n" +
      "OK: use the account's progress here (this device's is replaced).\n" +
      "Cancel: keep this device's progress and save it to your account.",
  );
}
