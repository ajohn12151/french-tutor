/// <reference lib="webworker" />
/**
 * Piper text-to-speech in a Web Worker: the same voices the bundled clips were
 * recorded with, for lines nobody could record in advance (the tutor's replies,
 * placement questions, Decode and Shadow sentences). iPhones often have no
 * French or Spanish system voice, so without this those lines were silent.
 *
 * Messages in:
 *   { type: "load", voice }                       voice: a key of VOICES
 *   { type: "speak", id, voice, text, rate }   rate: 1 = the voice's normal pace
 * Messages out:
 *   { type: "progress", voice, pct } | { type: "ready", voice }
 *   { type: "audio", id, pcm: Float32Array, sampleRate } | { type: "error", id?, voice?, message }
 */
import * as ort from "onnxruntime-web/wasm";
import { createPiperPhonemize } from "./vendor/piper-phonemize.js";

const HF = "https://huggingface.co/rhasspy/piper-voices/resolve/main";
const VOICES: Record<string, string> = {
  "fr_FR-siwis-medium": "fr/fr_FR/siwis/medium/fr_FR-siwis-medium", // ~63 MB, same voice as the French clips
  "es_MX-claude-high": "es/es_MX/claude/high/es_MX-claude-high", // ~114 MB, same voice as the Spanish clips
};
const CACHE = "piper-voices-v1";

ort.env.wasm.wasmPaths = "/ort/";
ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which the site doesn't have

interface Config {
  audio: { sample_rate: number };
  espeak: { voice: string };
  inference: { noise_scale: number; length_scale: number; noise_w: number };
  speaker_id_map?: Record<string, number>;
}
interface Loaded {
  session: ort.InferenceSession;
  config: Config;
}

const loaded = new Map<string, Promise<Loaded>>();

/** Fetch through the Cache API so the model downloads once, then works offline. */
async function cachedFetch(url: string, onProgress?: (pct: number) => void): Promise<ArrayBuffer> {
  const cache = await caches.open(CACHE).catch(() => null);
  const hit = await cache?.match(url);
  if (hit) {
    onProgress?.(100);
    return hit.arrayBuffer();
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Couldn't download the voice (${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  let last = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    const pct = total ? Math.floor((got / total) * 100) : 0;
    if (pct !== last) onProgress?.((last = pct));
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const p of parts) {
    buf.set(p, o);
    o += p.length;
  }
  await cache?.put(url, new Response(buf, { headers: { "content-type": "application/octet-stream" } })).catch(() => {});
  return buf.buffer;
}

function load(voice: string): Promise<Loaded> {
  let p = loaded.get(voice);
  if (p) return p;
  const path = VOICES[voice];
  if (!path) return Promise.reject(new Error(`Unknown voice ${voice}`));
  p = (async () => {
    const config = JSON.parse(new TextDecoder().decode(await cachedFetch(`${HF}/${path}.onnx.json`))) as Config;
    const model = await cachedFetch(`${HF}/${path}.onnx`, (pct) => self.postMessage({ type: "progress", voice, pct }));
    const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"] });
    return { session, config };
  })();
  p.then(
    () => self.postMessage({ type: "ready", voice }),
    () => loaded.delete(voice), // let a later call retry after a network drop
  );
  loaded.set(voice, p);
  return p;
}

// The phonemizer is an Emscripten program that exits after one run, so it's
// re-instantiated per sentence, from bytes kept in memory after the first fetch.
let phonemizerFiles: Promise<{ wasm: ArrayBuffer; data: ArrayBuffer }> | null = null;
function phonemizer() {
  phonemizerFiles ??= Promise.all([
    fetch("/piper/piper_phonemize.wasm").then((r) => r.arrayBuffer()),
    fetch("/piper/piper_phonemize.data").then((r) => r.arrayBuffer()),
  ]).then(([wasm, data]) => ({ wasm, data }));
  phonemizerFiles.catch(() => (phonemizerFiles = null));
  return phonemizerFiles;
}

async function phonemeIds(text: string, espeakVoice: string): Promise<number[]> {
  const { wasm, data } = await phonemizer();
  return new Promise<number[]>((resolve, reject) => {
    let out = "";
    createPiperPhonemize({
      wasmBinary: wasm,
      getPreloadedPackage: () => data,
      locateFile: (f: string) => `/piper/${f}`,
      print: (line: string) => {
        out += line;
        try {
          resolve(JSON.parse(out).phoneme_ids as number[]);
        } catch {
          /* partial line */
        }
      },
      printErr: () => {},
    })
      .then((mod: { callMain: (args: string[]) => void }) => {
        mod.callMain(["-l", espeakVoice, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
        if (!out) reject(new Error("Phonemizer produced nothing"));
      })
      .catch(reject);
  });
}

async function speak(voice: string, text: string, rate = 1): Promise<{ pcm: Float32Array; sampleRate: number }> {
  const { session, config } = await load(voice);
  const ids = await phonemeIds(text, config.espeak.voice);
  const { noise_scale, length_scale, noise_w } = config.inference;
  const feeds: Record<string, ort.Tensor> = {
    input: new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor("float32", Float32Array.from([noise_scale, length_scale / Math.min(2, Math.max(0.5, rate)), noise_w]), [3]),
  };
  if (config.speaker_id_map && Object.keys(config.speaker_id_map).length) {
    feeds.sid = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
  }
  const { output } = await session.run(feeds);
  return { pcm: new Float32Array(output.data as Float32Array), sampleRate: config.audio.sample_rate };
}

// Lines are spoken in order; one at a time keeps memory flat on phones.
let queue: Promise<unknown> = Promise.resolve();

self.onmessage = (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === "load") {
    load(msg.voice).catch((err) =>
      self.postMessage({ type: "error", voice: msg.voice, message: err instanceof Error ? err.message : String(err) }),
    );
  } else if (msg.type === "speak") {
    queue = queue.then(() =>
      speak(msg.voice, msg.text, msg.rate).then(
        ({ pcm, sampleRate }) => self.postMessage({ type: "audio", id: msg.id, pcm, sampleRate }, [pcm.buffer]),
        (err) => self.postMessage({ type: "error", id: msg.id, message: err instanceof Error ? err.message : String(err) }),
      ),
    );
  }
};
