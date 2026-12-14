"use client";

import { useEffect, useState } from "react";
import { currentUser, lastSyncedAt, push, sendSignInLink, signOut, supabase, syncAvailable } from "@/lib/sync";

/** Settings card: sign in by email link so progress follows you between devices. */
export default function SyncCard() {
  const [email, setEmail] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!syncAvailable) return;
    const refresh = () => {
      void currentUser().then((u) => setEmail(u?.email ?? null));
      setSyncedAt(lastSyncedAt());
    };
    refresh();
    const sub = supabase()?.auth.onAuthStateChange((event) => {
      refresh();
      // Just came back from the email link: reload so the app pulls or uploads straight away.
      if (event === "SIGNED_IN" && location.hash.includes("access_token")) location.assign("/");
    });
    window.addEventListener("tutor-sync", refresh);
    return () => {
      sub?.data.subscription.unsubscribe();
      window.removeEventListener("tutor-sync", refresh);
    };
  }, []);

  if (!syncAvailable) return null;

  async function act(fn: () => Promise<string>) {
    setBusy(true);
    setNote(null);
    try {
      setNote(await fn());
    } catch (err) {
      setNote(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginTop: 24 }}>
      <h2>Sync across devices</h2>
      {email ? (
        <>
          <p>
            Signed in as <strong>{email}</strong>. Your progress saves to your account and follows you to any device
            you sign in on.
          </p>
          <p className="status">
            {syncedAt ? `Last synced ${new Date(syncedAt).toLocaleString()}` : "Not synced yet"}
          </p>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <button className="ghost" disabled={busy} onClick={() => act(async () => (await push(), "Synced."))}>
              Sync now
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => act(async () => (await signOut(), "Signed out. Progress stays on this device."))}
            >
              Sign out
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await sendSignInLink(input.trim());
              return "Check your email and open the link on this device.";
            });
          }}
        >
          <p>Sign in to keep your progress on your phone and laptop. No password: we email you a link.</p>
          <label className="field">
            <span>Email</span>
            <input type="email" required autoComplete="email" value={input} onChange={(e) => setInput(e.target.value)} />
          </label>
          <button className="primary" disabled={busy || !input.trim()} style={{ marginTop: 10 }}>
            Email me a sign-in link
          </button>
        </form>
      )}
      {note && <p style={{ marginTop: 10 }}>{note}</p>}
    </div>
  );
}
