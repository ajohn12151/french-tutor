"use client";

import { NEW_PER_DAY_KEY, NEW_PER_DAY_OPTIONS, newPerDay } from "@/lib/core-vocab";
import { useRef, useState } from "react";
import Link from "next/link";
import { exportDb, importDb, resetDb } from "@/lib/db";
import { saveSettings } from "@/lib/anthropic";
import KeySetup from "../KeySetup";
import SoundCheck from "../SoundCheck";
import SyncCard from "../SyncCard";

export default function Settings() {
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function download() {
    const blob = new Blob([exportDb() as BlobPart], { type: "application/vnd.sqlite3" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tutor-${new Date().toISOString().slice(0, 10)}.db`;
    a.click();
    URL.revokeObjectURL(a.href);
    localStorage.setItem("tutor.lastExport", String(Date.now()));
  }

  async function upload(file: File) {
    try {
      await importDb(new Uint8Array(await file.arrayBuffer()));
      setNote(`Imported ${file.name}.`);
    } catch (err) {
      setNote(`That file isn't a tutor database (${err instanceof Error ? err.message : String(err)}).`);
    }
  }

  async function reset() {
    if (!confirm("Delete all progress stored in this browser? This can't be undone unless you exported a backup.")) return;
    await resetDb();
    setNote("Progress deleted.");
  }

  return (
    <>
      <div className="masthead">
        <h1>Settings</h1>
        <Link href="/" className="level">
          Done
        </Link>
      </div>

      {note && <div className="banner warn">{note}</div>}

      <SyncCard />

      <SoundCheck />

      <KeySetup onDone={() => setNote("Saved.")} />
      <button
        className="danger"
        style={{ width: "100%", marginTop: 10 }}
        onClick={() => {
          saveSettings({ apiKey: null });
          setNote("Key removed from this browser.");
        }}
      >
        Remove my key from this browser
      </button>

      <div className="card" style={{ marginTop: 24 }}>
        <h2>New words per day</h2>
        <p>How many new core words each day&apos;s lesson brings in. Words you&apos;ve met come back in Review.</p>
        <select
          defaultValue={newPerDay()}
          aria-label="New words per day"
          onChange={(e) => {
            localStorage.setItem(NEW_PER_DAY_KEY, e.target.value);
            setNote(`${e.target.value} new words a day.`);
          }}
        >
          {NEW_PER_DAY_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n} a day
            </option>
          ))}
        </select>
      </div>

      <div className="card" style={{ marginTop: 24 }}>
        <h2>Your data</h2>
        <p>
          Progress is a SQLite database kept in this browser. Export it as a backup, or import a{" "}
          <code>tutor.db</code> from another browser or an older local install.
        </p>
      </div>
      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <button onClick={download}>Export tutor.db</button>
        <button onClick={() => fileRef.current?.click()}>Import tutor.db</button>
        <button className="danger" onClick={reset}>
          Delete all progress
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".db,.sqlite,application/octet-stream"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
          e.target.value = "";
        }}
      />
    </>
  );
}
