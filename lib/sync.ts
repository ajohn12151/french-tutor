"use client";

import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { exportDb, importDb, hasProgress } from "./db";

/**
 * Optional sync across devices through the deployer's own Supabase project
 * (see README). Without NEXT_PUBLIC_SUPABASE_* the app stays local-only.
 *
 * The whole progress database is one snapshot row per user, with a version
 * number. Each device remembers the version it last pulled or pushed, and
 * whether it has changes since. Settings and the Claude key are NOT synced:
 * they stay in each browser's localStorage.
 *
 * ponytail: last-write-wins on the whole database. Using two devices at the
 * same time, the later push wins and the other device's unsynced answers are
 * lost. Fine for one learner; merge per table if that ever bites.
 */

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const syncAvailable = Boolean(URL_ && ANON);

const VERSION_KEY = "tutor.sync.version";
const DIRTY_KEY = "tutor.sync.dirty";
const SYNCED_AT_KEY = "tutor.sync.at";

let _client: SupabaseClient | null = null;
export function supabase(): SupabaseClient | null {
  if (!syncAvailable || typeof window === "undefined") return null;
  return (_client ??= createClient(URL_!, ANON!));
}

export async function currentUser(): Promise<User | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.user ?? null;
}

export async function sendSignInLink(email: string): Promise<void> {
  const sb = supabase();
  if (!sb) throw new Error("Sync isn't set up on this site.");
  const { error } = await sb.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${location.origin}/settings` },
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  await supabase()?.auth.signOut();
  localStorage.removeItem(VERSION_KEY);
  localStorage.removeItem(DIRTY_KEY);
  localStorage.removeItem(SYNCED_AT_KEY);
  notify();
}

export function lastSyncedAt(): string | null {
  return localStorage.getItem(SYNCED_AT_KEY);
}

const localVersion = () => Number(localStorage.getItem(VERSION_KEY) ?? -1);
const isDirty = () => localStorage.getItem(DIRTY_KEY) === "1";

function markSynced(version: number) {
  localStorage.setItem(VERSION_KEY, String(version));
  localStorage.removeItem(DIRTY_KEY);
  localStorage.setItem(SYNCED_AT_KEY, new Date().toISOString());
  notify();
}

function notify() {
  window.dispatchEvent(new Event("tutor-sync"));
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Importing a pulled snapshot saves locally too; that save must not count as a local change. */
let applying = false;

/**
 * Bring this device up to date. Returns true if the local database was
 * replaced (callers re-render). `askIfConflict` is called when this device and
 * the account both have progress that the other hasn't seen; true = use the account's.
 */
export async function pull(askIfConflict: () => boolean): Promise<boolean> {
  const sb = supabase();
  const user = await currentUser();
  if (!sb || !user) return false;

  const { data, error } = await sb.from("snapshots").select("data, version").eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  if (!data) {
    await push(); // first device for this account: upload what's here
    return false;
  }
  if (data.version === localVersion()) {
    if (isDirty()) await push();
    return false;
  }
  // The account has a version this device hasn't seen.
  const neverSynced = localVersion() < 0;
  const conflict = isDirty() || (neverSynced && hasProgress());
  if (conflict && !askIfConflict()) {
    // Keep this device's progress and make it the account's.
    localStorage.setItem(VERSION_KEY, String(data.version));
    localStorage.setItem(DIRTY_KEY, "1");
    await push();
    return false;
  }
  applying = true;
  try {
    await importDb(fromBase64(data.data));
  } finally {
    applying = false;
  }
  markSynced(data.version);
  return true;
}

let pushing: Promise<void> | null = null;

/** Upload this device's database. */
export async function push(): Promise<void> {
  if (pushing) return pushing;
  pushing = (async () => {
    const sb = supabase();
    const user = await currentUser();
    if (!sb || !user) return;
    const next = localVersion() + 1;
    const row = { user_id: user.id, data: toBase64(exportDb()), version: next, updated_at: new Date().toISOString() };
    if (localVersion() < 0) {
      const { error } = await sb.from("snapshots").insert(row);
      if (error) throw error;
    } else {
      // Only replace the version we last saw; if another device pushed since, pull first.
      const { data, error } = await sb
        .from("snapshots")
        .update(row)
        .eq("user_id", user.id)
        .eq("version", localVersion())
        .select("version");
      if (error) throw error;
      if (!data?.length) {
        window.dispatchEvent(new Event("tutor-sync-behind"));
        return;
      }
    }
    markSynced(next);
  })().finally(() => (pushing = null));
  return pushing;
}

let timer: ReturnType<typeof setTimeout> | null = null;

/** Wire local saves to uploads. Call once in the browser. */
export function startSync(onBehind: () => void): void {
  if (!syncAvailable) return;
  window.addEventListener("tutor-db-saved", () => {
    if (applying) return;
    localStorage.setItem(DIRTY_KEY, "1");
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void push().catch(() => {}), 8000);
  });
  window.addEventListener("tutor-sync-behind", onBehind);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && isDirty()) void push().catch(() => {});
    if (document.visibilityState === "visible") onBehind();
  });
}
