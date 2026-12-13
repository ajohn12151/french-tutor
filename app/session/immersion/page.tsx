"use client";

import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface GateStatus {
  unlocked: boolean;
  reason: string;
  coreMastered: number;
  coreTotal: number;
  immersionMinutes: number;
  requiredImmersionMinutes: number;
}

type Comprehension = "too_easy" | "just_right" | "too_hard";

const BUCKETS: { value: Comprehension; label: string }[] = [
  { value: "too_easy", label: "Too easy" },
  { value: "just_right", label: "Just right" },
  { value: "too_hard", label: "Too hard" },
];

export default function ImmersionPage() {
  const [gate, setGate] = useState<GateStatus | null>(null);
  const [minutes, setMinutes] = useState("30");
  const [busy, setBusy] = useState(false);
  const [buildingDeck, setBuildingDeck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await apiFetch("/api/immersion");
    const data = (await res.json()) as { gate: GateStatus };
    setGate(data.gate);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function log(comprehension: Comprehension) {
    const mins = Number(minutes);
    if (!mins || mins <= 0) {
      setError("Enter how many minutes you watched first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/immersion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minutes: mins, comprehension }),
      });
      const data = (await res.json()) as { gate: GateStatus; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Couldn't log that.");
      setGate(data.gate);
      setNote(`Logged ${mins} min.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't log that.");
    } finally {
      setBusy(false);
    }
  }

  async function buildDeck() {
    setBuildingDeck(true);
    setError(null);
    try {
      const res = await apiFetch("/api/core-vocab", { method: "POST" });
      const data = (await res.json()) as { added: number; total: number; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Couldn't build the deck.");
      setNote(`Added ${data.added} new core words.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't build the deck.");
    } finally {
      setBuildingDeck(false);
    }
  }

  const immersionHours = gate ? (gate.immersionMinutes / 60).toFixed(1) : "0";
  const requiredHours = gate ? Math.round(gate.requiredImmersionMinutes / 60) : 0;

  return (
    <>
      <div className="masthead">
        <h1>Immersion</h1>
        <Link href="/" className="level">
          home
        </Link>
      </div>

      <p>
        Watch native-level shows or podcasts outside the app, then log it here. This — not time spent
        in this app — is what the gate below actually tracks: comprehension, not activity.
      </p>

      {gate && (
        <div className={gate.unlocked ? "banner" : "banner warn"}>
          {gate.unlocked ? (
            <>
              Talk is unlocked ({gate.reason === "placement_credit" ? "credited from your placement" : "comprehension threshold met"}).{" "}
              <Link href="/session/conversation">Start talking →</Link>
            </>
          ) : (
            <>
              Talk is locked. Core vocabulary: {gate.coreMastered}/{gate.coreTotal} mastered. Immersion:{" "}
              {immersionHours}h logged of {requiredHours}h needed.
            </>
          )}
        </div>
      )}

      <div className="card">
        <h2>Frequency-core deck</h2>
        <p>
          The first ~1,000 words, highest frequency first. Build it once, then drill it in Review —
          mastering it is most of what unlocks Talk.
        </p>
        <button className="ghost" onClick={buildDeck} disabled={buildingDeck} style={{ width: "100%" }}>
          {buildingDeck ? "Building…" : "Build / top up deck"}
        </button>
      </div>

      <div className="card">
        <h2>Log a session</h2>
        <label style={{ display: "block", marginBottom: 8 }}>
          Minutes watched
          <input
            type="number"
            min={1}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4 }}
          />
        </label>
        <p style={{ marginBottom: 8 }}>How much did you understand?</p>
        <div style={{ display: "flex", gap: 8 }}>
          {BUCKETS.map((b) => (
            <button key={b.value} className="ghost" disabled={busy} onClick={() => log(b.value)} style={{ flex: 1 }}>
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {note && <p>{note}</p>}
      {error && <div className="banner warn">{error}</div>}
    </>
  );
}
