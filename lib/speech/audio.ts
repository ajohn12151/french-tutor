"use client";

import index from "../../data/audio-index.json";

/**
 * Pre-recorded clips for every bundled line (core words, example sentences,
 * sound pairs, starter drills), made offline by scripts/make-audio.py. Phones
 * often have no text-to-speech voice for the language, so anything we know in
 * advance plays from a real audio file instead.
 */

const AVAILABLE: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(index as Record<string, string[]>).map(([lang, ids]) => [lang, new Set(ids)]),
);

/** FNV-1a 32-bit over the UTF-8 of the NFC text: must match audio_id() in scripts/make-audio.py. */
export function audioId(text: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text.trim().normalize("NFC"))) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * URLs that play `text`, or null if any part isn't recorded. A line like
 * "vu. vous." (the "hear both" button) is played as its recorded parts.
 */
export function recordedUrls(bcp47: string, text: string): string[] | null {
  const lang = bcp47.split("-")[0];
  const have = AVAILABLE[lang];
  if (!have) return null;
  const url = (t: string) => (have.has(audioId(t)) ? `/audio/${lang}/${audioId(t)}.mp3` : null);
  const whole = url(text);
  if (whole) return [whole];
  const parts = text
    .split(/\.(?:\s+|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  const urls = parts.map(url);
  return urls.every(Boolean) ? (urls as string[]) : null;
}
