"use client";

/**
 * Main-thread side of the in-browser Piper voice (see piper.worker.ts).
 * synthesize() returns a WAV blob URL for any line; the browser provider plays
 * it on the same audio element as the pre-recorded clips.
 */

/**
 * iPhone gives a web page little memory, so Spanish there uses a smaller Mexican
 * voice. French keeps the full voice everywhere: the smaller build of it has no
 * nasal vowels ("bonjour" comes out "bojour"), which a tutor can't have.
 */
const isIOS = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
const VOICE_FOR = (): Record<string, string> =>
  isIOS() ? { fr: "fr_FR-siwis-medium", es: "es_MX-ald-medium" } : { fr: "fr_FR-siwis-medium", es: "es_MX-claude-high" };
const MB: Record<string, number> = {
  "fr_FR-siwis-medium": 63,
  "es_MX-ald-medium": 63,
  "es_MX-claude-high": 114,
};
/** Download size in MB for a language's voice, for the "getting the voice ready" note. */
export function voiceMB(bcp47: string): number {
  return MB[voiceOf(bcp47) ?? ""] ?? 60;
}

type Msg =
  | { type: "progress"; voice: string; pct: number }
  | { type: "ready"; voice: string }
  | { type: "audio"; id: number; pcm: Float32Array; sampleRate: number }
  | { type: "error"; id?: number; voice?: string; message: string };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (url: string) => void; reject: (e: Error) => void }>();
const ready = new Set<string>();
const failed = new Map<string, string>();
const progress = new Map<string, number>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./piper.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (m.type === "progress") {
      progress.set(m.voice, m.pct);
      notify();
    } else if (m.type === "ready") {
      ready.add(m.voice);
      failed.delete(m.voice);
      notify();
    } else if (m.type === "audio") {
      pending.get(m.id)?.resolve(URL.createObjectURL(wav(m.pcm, m.sampleRate)));
      pending.delete(m.id);
    } else if (m.type === "error") {
      if (m.id !== undefined) {
        pending.get(m.id)?.reject(new Error(m.message));
        pending.delete(m.id);
      } else if (m.voice) {
        failed.set(m.voice, m.message);
        notify();
      }
    }
  };
  worker.onerror = (e) => {
    const err = new Error(`Voice worker failed: ${e.message || "could not start"}`);
    pending.forEach((p) => p.reject(err));
    pending.clear();
    // A crashed worker (often out of memory on a phone) took any half-loaded voice with it.
    for (const v of progress.keys()) if (!ready.has(v)) failed.set(v, err.message);
    worker = null;
    notify();
  };
  return worker;
}

const voiceOf = (bcp47: string): string | undefined => VOICE_FOR()[bcp47.split("-")[0].toLowerCase()];

export function hasPiperVoice(bcp47: string): boolean {
  return Boolean(voiceOf(bcp47));
}

export interface VoiceState {
  status: "none" | "idle" | "loading" | "ready" | "failed";
  pct: number;
  error?: string;
}

export function voiceState(bcp47: string): VoiceState {
  const v = voiceOf(bcp47);
  if (!v) return { status: "none", pct: 0 };
  if (ready.has(v)) return { status: "ready", pct: 100 };
  if (failed.has(v)) return { status: "failed", pct: 0, error: failed.get(v) };
  if (progress.has(v)) return { status: "loading", pct: progress.get(v) ?? 0 };
  return { status: "idle", pct: 0 };
}

export function onVoiceState(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Start downloading (or loading from cache) the voice for a language. Safe to call repeatedly. */
export function preloadVoice(bcp47: string): void {
  const v = voiceOf(bcp47);
  if (!v || ready.has(v) || (progress.has(v) && !failed.has(v))) return;
  if (failed.has(v)) {
    // A worker that ran out of memory stays broken: start a fresh one.
    worker?.terminate();
    worker = null;
    ready.clear();
  }
  failed.delete(v);
  progress.set(v, 0);
  notify();
  getWorker().postMessage({ type: "load", voice: v });
}

/**
 * Throw the voice engine away and start a fresh one. iPhone can kill a worker
 * that runs short of memory without telling us, which leaves every line
 * waiting forever; this is the way out.
 */
export function resetVoice(bcp47: string): void {
  worker?.terminate();
  worker = null;
  const err = new Error("Echo's voice engine restarted");
  pending.forEach((p) => p.reject(err));
  pending.clear();
  made.clear();
  ready.clear();
  progress.clear();
  failed.clear();
  notify();
  preloadVoice(bcp47);
}

// Replaying a line (the "again" button, going back a card) shouldn't synthesize it twice.
const made = new Map<string, Promise<string>>();
const MAX_MADE = 60;

/** A blob URL of `text` spoken by the language's Piper voice. */
export function synthesize(bcp47: string, text: string, rate = 1): Promise<string> {
  const v = voiceOf(bcp47);
  if (!v) return Promise.reject(new Error(`No voice for ${bcp47}`));
  const key = `${v}|${rate}|${text}`;
  const hit = made.get(key);
  if (hit) return hit;
  const id = nextId++;
  const p = new Promise<string>((resolve, reject) => {
    // A line takes about a second once the voice is loaded; the first download can take minutes.
    const limit = ready.has(v) ? 20_000 : 180_000;
    const timer = setTimeout(() => {
      if (!pending.has(id)) return;
      pending.delete(id);
      reject(new Error("Echo's voice took too long"));
    }, limit);
    pending.set(id, {
      resolve: (u: string) => {
        clearTimeout(timer);
        resolve(u);
      },
      reject: (e: Error) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    getWorker().postMessage({ type: "speak", id, voice: v, text, rate });
  });
  made.set(key, p);
  p.catch(() => made.delete(key));
  if (made.size > MAX_MADE) {
    const [oldKey, oldP] = made.entries().next().value!;
    made.delete(oldKey);
    void oldP.then((url) => URL.revokeObjectURL(url), () => {});
  }
  return p;
}

/** 16-bit mono WAV from float PCM. */
function wav(pcm: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
