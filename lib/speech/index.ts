"use client";

import { BrowserSpeechProvider } from "./browser";
import type { SpeechProvider } from "./types";

/**
 * One place decides which speech engine the app uses.
 *
 * Swapping to ElevenLabs later is: write `elevenlabs.ts` implementing
 * SpeechProvider, then change the line below. Nothing else in the app knows
 * or cares which engine is active.
 */

let instance: SpeechProvider | null = null;

export function getSpeech(): SpeechProvider {
  if (!instance) {
    instance = new BrowserSpeechProvider();
  }
  return instance;
}

/** Used by tests and by a future settings toggle. */
export function setSpeechProvider(provider: SpeechProvider): void {
  instance?.cancel();
  instance = provider;
}

export { unlockAudio, waitForVoices, micEngine, MIC_ENGINE_KEY, WHISPER_FAILED_KEY, type MicEngine } from "./browser";
export { preloadWhisper, whisperReady } from "./whisper";
export * from "./types";
