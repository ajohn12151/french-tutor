/// <reference lib="webworker" />
/**
 * Runs Whisper off the main thread. Messages in:
 *   { type: "load", model }   model: "base" | "tiny"
 *   { type: "transcribe", id, audio: Float32Array (16 kHz mono), language }
 * Messages out:
 *   { type: "progress", pct } | { type: "ready" } | { type: "error", id?, message }
 *   { type: "result", id, text }
 */
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

// ONNX Runtime's WebAssembly comes from this site (copied by scripts/copy-wasm.mjs), not a CDN.
// The plain build is enough for device "wasm"; the CDN default was the larger WebGPU-capable one.
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = { mjs: "/ort/ort-wasm-simd-threaded.mjs", wasm: "/ort/ort-wasm-simd-threaded.wasm" };
}

const MODELS: Record<string, string> = {
  base: "onnx-community/whisper-base", // ~77 MB q8
  tiny: "onnx-community/whisper-tiny", // ~40 MB q8: for phones that can't spare the memory (iPhone)
};
let model = "base";

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
let lastPct = -1;

function load(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (asr) return asr;
  lastPct = -1;
  asr = pipeline("automatic-speech-recognition", MODELS[model] ?? MODELS.base, {
    // WASM + q8 (~77 MB). Measured on desktop Chrome for a 1.7 s French line:
    // WASM q8 ~4.0 s (2.3 s when crossOriginIsolated enables threads), WebGPU q8
    // ~4.5 s (int8 ops fall back off the GPU), WebGPU fp32-encoder/q4-decoder
    // ~2.0 s but a 206 MB download — not worth it on a phone.
    device: "wasm",
    dtype: "q8",
    progress_callback: (p: { status: string; progress?: number }) => {
      if (p.status !== "progress_total" || typeof p.progress !== "number") return;
      const pct = Math.floor(p.progress);
      if (pct !== lastPct) self.postMessage({ type: "progress", pct: (lastPct = pct) });
    },
  });
  asr.then(
    () => self.postMessage({ type: "ready" }),
    () => (asr = null), // let a later call retry after e.g. a network drop
  );
  return asr;
}

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  try {
    if (msg.type === "load") {
      if (msg.model && msg.model !== model && !asr) model = msg.model;
      await load();
    } else if (msg.type === "transcribe") {
      const p = await load();
      const out = await p(msg.audio as Float32Array, { language: msg.language, task: "transcribe" });
      const text = (Array.isArray(out) ? out[0]?.text : out.text) ?? "";
      self.postMessage({ type: "result", id: msg.id, text: text.trim() });
    }
  } catch (err) {
    self.postMessage({ type: "error", id: msg.id, message: err instanceof Error ? err.message : String(err) });
  }
};
