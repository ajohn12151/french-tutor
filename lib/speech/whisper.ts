"use client";

import type { ListenOptions, Transcript } from "./types";

/**
 * On-device speech recognition with Whisper (onnx-community/whisper-base, q8,
 * ~77 MB downloaded once from the Hugging Face CDN and cached by the browser).
 * The model runs in a Web Worker; this file owns the mic, a simple energy VAD
 * that decides when the learner's turn is over, and the 16 kHz resample.
 */

const LANGS: Record<string, string> = { fr: "french", es: "spanish", zh: "chinese", hi: "hindi" };

const NO_SPEECH_MS = 6000; // give up if nothing is said at all
const MAX_TURN_MS = 45000; // hard cap on one recording (a placement answer can run long)
const PRE_ROLL_MS = 300; // keep audio from just before the VAD fired, so first syllables aren't clipped
const MIN_THRESHOLD = 0.006; // RMS floor for "speech" on a quiet line (iPhone's voice processing is quiet)
const KEEP_RATIO = 0.6; // once talking, quieter syllables still count as speech: 60% of the start threshold
// ponytail: plain RMS-over-noise-floor VAD; swap for Silero VAD if noisy rooms trip it.

// ---- worker / model ---------------------------------------------------------

type WorkerMsg =
  | { type: "progress"; pct: number }
  | { type: "ready" }
  | { type: "result"; id: number; text: string }
  | { type: "error"; id?: number; message: string };

let worker: Worker | null = null;
let ready = false;
let loading: Promise<void> | null = null;
const progressListeners = new Set<(pct: number) => void>();
const pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
let nextId = 1;
let loadFailed: ((err: Error) => void) | null = null;

/**
 * iPhone Safari often can't give WebAssembly enough memory for the base model
 * ("RangeError: Out of memory"), so phones there start on tiny. Elsewhere a
 * failed base load retries once on tiny in a fresh worker (a failed WASM
 * backend stays failed inside the old one).
 */
const isIOS = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
let model: "base" | "tiny" = isIOS() ? "tiny" : "base";

/** Errors that mean "Whisper can't run here", as opposed to the mic or a single bad transcription. */
export class WhisperUnavailableError extends Error {}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<WorkerMsg>) => {
    const m = e.data;
    if (m.type === "progress") progressListeners.forEach((fn) => fn(m.pct));
    else if (m.type === "result") {
      pending.get(m.id)?.resolve(m.text);
      pending.delete(m.id);
    } else if (m.type === "error" && m.id !== undefined) {
      pending.get(m.id)?.reject(new Error(`Whisper failed: ${m.message}`));
      pending.delete(m.id);
    }
  };
  // A worker that fails to start (bad chunk, CSP) must not leave callers hanging.
  worker.onerror = (e) => {
    const err = new Error(`Speech model worker failed: ${e.message || "could not start"}`);
    pending.forEach((p) => p.reject(err));
    pending.clear();
    loadFailed?.(err);
    worker = null;
  };
  return worker;
}

/** Download (or load from cache) and initialise the model. Safe to call repeatedly. */
export function preloadWhisper(onProgress?: (pct: number) => void): Promise<void> {
  return loadOnce(onProgress).catch((err) => {
    if (model === "tiny") throw new WhisperUnavailableError(err instanceof Error ? err.message : String(err));
    model = "tiny";
    worker?.terminate();
    worker = null;
    return loadOnce(onProgress).catch((err2) => {
      throw new WhisperUnavailableError(err2 instanceof Error ? err2.message : String(err2));
    });
  });
}

function loadOnce(onProgress?: (pct: number) => void): Promise<void> {
  if (ready) {
    onProgress?.(100);
    return Promise.resolve();
  }
  if (onProgress) progressListeners.add(onProgress);
  loading ??= new Promise<void>((resolve, reject) => {
    const w = getWorker();
    loadFailed = (err) => {
      progressListeners.clear();
      loading = loadFailed = null;
      reject(err);
    };
    const onMsg = (e: MessageEvent<WorkerMsg>) => {
      const m = e.data;
      if (m.type === "ready") {
        ready = true;
        progressListeners.forEach((fn) => fn(100));
      } else if (m.type === "error" && m.id === undefined) {
        w.removeEventListener("message", onMsg);
        progressListeners.clear();
        loading = loadFailed = null;
        reject(new Error(`Couldn't load the speech model: ${m.message}`));
        return;
      } else return;
      w.removeEventListener("message", onMsg);
      progressListeners.clear();
      loading = loadFailed = null;
      resolve();
    };
    w.addEventListener("message", onMsg);
    w.postMessage({ type: "load", model });
  });
  return loading;
}

export function whisperReady(): boolean {
  return ready;
}

function transcribe(audio: Float32Array, language: string): Promise<string> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ type: "transcribe", id, audio, language }, [audio.buffer]);
  });
}

// ---- recording --------------------------------------------------------------

/**
 * Safari's Audio Session API (iOS 17+). "playback" keeps the tutor audible when
 * the iPhone's silent switch is on; "play-and-record" while the mic is open.
 * A no-op elsewhere.
 */
export function setAudioSession(type: "playback" | "play-and-record"): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session && session.type !== type) {
    try {
      session.type = type;
    } catch {
      /* unsupported value on this browser */
    }
  }
}

/**
 * One AudioContext for the whole page. iPhone Safari only starts an
 * AudioContext from inside a tap; a new one per turn worked for the first
 * answer but stayed suspended when Talk reopened the mic by itself, so the
 * mic heard nothing. unlockAudio() (called on taps) creates and resumes it.
 */
let sharedCtx: AudioContext | null = null;
function audioCtx(): AudioContext {
  if (!sharedCtx || sharedCtx.state === "closed") sharedCtx = new AudioContext();
  return sharedCtx;
}
export function unlockWhisperAudio(): void {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  void audioCtx().resume().catch(() => {});
}

let active: { cancel: () => void; finish: () => void } | null = null;

/** End the current recording now and transcribe what was said. */
export function finishWhisper(): void {
  active?.finish();
}

/** Abort an in-progress listen; it resolves with empty text. */
export function cancelWhisper(): void {
  active?.cancel();
}

export async function listenWhisper(opts: ListenOptions): Promise<Transcript> {
  active?.cancel();
  const language = LANGS[opts.lang.split("-")[0].toLowerCase()];
  if (!language) throw new Error(`Whisper has no language mapping for ${opts.lang}`);
  const silenceMs = opts.silenceTimeoutMs ?? 2500;

  // Start the model loading in parallel with recording; awaited before transcribing.
  const modelReady = preloadWhisper();
  modelReady.catch(() => {}); // surfaced below, not as an unhandled rejection

  // Resumed before the first await so iOS treats it as part of the tap gesture, when there is one.
  const ctx = audioCtx();
  let cancelled = false;
  let stopRecording: () => void = () => {};
  const empty: Transcript = { text: "", confidence: 0, durationMs: 0 };
  const me = {
    cancel: () => {
      cancelled = true;
      stopRecording();
    },
    finish: () => stopRecording(),
  };
  active = me;

  let stream: MediaStream;
  try {
    void ctx.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    if (active === me) active = null;
    const name = err instanceof DOMException ? err.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      throw new Error(
        "Microphone permission denied. On a phone this usually means the page isn't " +
          "served over HTTPS — see the HTTPS note in the README.",
      );
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
  if (cancelled) {
    stream.getTracks().forEach((t) => t.stop());
    return empty;
  }

  const rate = ctx.sampleRate;
  setAudioSession("play-and-record");
  let frames = 0; // audio callbacks seen: zero means the browser kept the AudioContext paused
  let stalled = false;
  const { samples, speechMs } = await new Promise<{ samples: Float32Array | null; speechMs: number }>((resolve) => {
    const src = ctx.createMediaStreamSource(stream);
    // ponytail: ScriptProcessorNode is deprecated but works everywhere with no extra file; move to an AudioWorklet if it glitches.
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    const chunks: Float32Array[] = [];
    let preRoll: Float32Array[] = [];
    let preRollLen = 0;
    let noiseFloor = 0;
    let voicedRun = 0;
    let startedAt = 0; // ms timestamps on the audio clock
    let lastVoiceAt = 0;
    let done = false;
    const t0 = performance.now();

    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(hardStop);
      proc.disconnect();
      src.disconnect();
      clearTimeout(stallCheck);
      stream.getTracks().forEach((t) => t.stop());
      setAudioSession("playback");
      if (active === me) active = null;
      if (!startedAt || cancelled) return resolve({ samples: null, speechMs: 0 });
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const all = new Float32Array(total);
      let o = 0;
      for (const c of chunks) {
        all.set(c, o);
        o += c.length;
      }
      resolve({ samples: all, speechMs: Math.round(lastVoiceAt - startedAt) });
    };
    stopRecording = finish;
    const hardStop = setTimeout(finish, MAX_TURN_MS);
    // Without a tap, iPhone may keep audio paused and no callbacks ever arrive: say so instead of waiting.
    const stallCheck = setTimeout(() => {
      if (frames === 0) {
        stalled = true;
        finish();
      }
    }, 3000);

    proc.onaudioprocess = (ev) => {
      frames++;
      if (done) return;
      const buf = new Float32Array(ev.inputBuffer.getChannelData(0));
      const now = performance.now() - t0;
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const threshold = Math.max(MIN_THRESHOLD, noiseFloor * 3);
      const voiced = rms > threshold;

      if (!startedAt) {
        // Track the room's noise level while waiting, and keep a short pre-roll.
        noiseFloor = noiseFloor ? noiseFloor * 0.95 + Math.min(rms, threshold) * 0.05 : rms;
        preRoll.push(buf);
        preRollLen += buf.length;
        while (preRollLen - preRoll[0].length > (rate * PRE_ROLL_MS) / 1000) preRollLen -= preRoll.shift()!.length;
        voicedRun = voiced ? voicedRun + 1 : 0;
        if (voicedRun >= 2) {
          // ~90 ms of sustained energy: a real voice, not a click.
          startedAt = lastVoiceAt = now;
          chunks.push(...preRoll);
          preRoll = [];
          opts.onSpeechStart?.();
        } else if (now > NO_SPEECH_MS) {
          finish();
        }
        return;
      }

      chunks.push(buf);
      if (rms > threshold * KEEP_RATIO) lastVoiceAt = now;
      else if (now - lastVoiceAt > silenceMs) finish();
    };
    src.connect(proc);
    proc.connect(ctx.destination); // Chrome only fires onaudioprocess when connected; output is silent
  });

  if (stalled && !cancelled) throw new Error("The browser paused the mic. Tap the mic to keep going.");
  if (!samples || cancelled) return empty;
  await modelReady;
  if (cancelled) return empty;
  const text = await transcribe(await resampleTo16k(samples, rate), language);
  if (cancelled) return empty;
  if (text) opts.onPartial?.(text);
  return { text, confidence: text ? 0.9 : 0, durationMs: speechMs };
}

/** Resample to Whisper's 16 kHz with the browser's own (anti-aliased) resampler. */
async function resampleTo16k(input: Float32Array, fromRate: number): Promise<Float32Array> {
  if (fromRate === 16000) return input;
  const off = new OfflineAudioContext(1, Math.ceil((input.length * 16000) / fromRate), 16000);
  const buf = off.createBuffer(1, input.length, fromRate);
  buf.copyToChannel(input as Float32Array<ArrayBuffer>, 0);
  const node = off.createBufferSource();
  node.buffer = buf;
  node.connect(off.destination);
  node.start();
  return (await off.startRendering()).getChannelData(0).slice();
}
