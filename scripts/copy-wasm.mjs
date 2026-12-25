// Copies the WebAssembly files the browser loads at runtime into public/:
// SQLite (sql.js), ONNX Runtime for the in-browser voice, and Piper's phonemizer.
// They come from node_modules on every install, so they're gitignored except sql-wasm.wasm.
import { copyFileSync, mkdirSync } from "node:fs";

const copies = [
  ["node_modules/sql.js/dist/sql-wasm.wasm", "public/sql-wasm.wasm"],
  ["node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs", "public/ort/ort-wasm-simd-threaded.mjs"],
  ["node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", "public/ort/ort-wasm-simd-threaded.wasm"],
  ["node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.wasm", "public/piper/piper_phonemize.wasm"],
  ["node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.data", "public/piper/piper_phonemize.data"],
];
for (const [from, to] of copies) {
  mkdirSync(to.slice(0, to.lastIndexOf("/")), { recursive: true });
  copyFileSync(from, to);
}
