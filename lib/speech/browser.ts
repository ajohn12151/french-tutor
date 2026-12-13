"use client";

import {
  SpeechUnsupportedError,
  type ListenOptions,
  type SpeakOptions,
  type SpeechProvider,
  type Transcript,
} from "./types";

/**
 * Free speech using what the browser already ships.
 *
 * Known limits, all of which are why `speech/types.ts` exists as a seam:
 *  - Recognition is processed on Google's/Apple's servers, so it needs network.
 *  - It returns text and a soft confidence number, never phoneme-level scoring.
 *  - The built-in French voice is intelligible but obviously synthetic.
 */
export class BrowserSpeechProvider implements SpeechProvider {
  readonly name = "browser";

  private recognition: SpeechRecognition | null = null;
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private voiceCache = new Map<string, SpeechSynthesisVoice>();
  private keepAlive: ReturnType<typeof setInterval> | null = null;

  get canListen(): boolean {
    if (typeof window === "undefined") return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  get canSpeak(): boolean {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  listen(opts: ListenOptions): Promise<Transcript> {
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Ctor) throw new SpeechUnsupportedError("Speech recognition");

    return new Promise<Transcript>((resolve, reject) => {
      const rec = new Ctor();
      this.recognition = rec;

      rec.lang = opts.lang;
      rec.interimResults = true;
      // `continuous` keeps the mic open across pauses; we decide when a turn is
      // over via our own silence timer rather than letting Chrome guess.
      rec.continuous = true;
      rec.maxAlternatives = 1;

      let finalText = "";
      let bestConfidence = 0;
      let speechStartedAt = 0;
      let settled = false;
      let silenceTimer: ReturnType<typeof setTimeout> | null = null;

      const silenceMs = opts.silenceTimeoutMs ?? 1800;

      const armSilenceTimer = () => {
        if (silenceTimer) clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
          // Turn is over. stop() lets pending results flush; abort() would drop them.
          try {
            rec.stop();
          } catch {
            /* already stopping */
          }
        }, silenceMs);
      };

      const cleanup = () => {
        if (silenceTimer) clearTimeout(silenceTimer);
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.onspeechstart = null;
        if (this.recognition === rec) this.recognition = null;
      };

      const settle = (value: Transcript) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      rec.onspeechstart = () => {
        if (!speechStartedAt) speechStartedAt = performance.now();
        opts.onSpeechStart?.();
      };

      rec.onresult = (ev) => {
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const result = ev.results[i];
          const alt = result[0];
          if (result.isFinal) {
            finalText += alt.transcript;
            bestConfidence = Math.max(bestConfidence, alt.confidence || 0);
          } else {
            interim += alt.transcript;
          }
        }
        if (!speechStartedAt) speechStartedAt = performance.now();
        opts.onPartial?.((finalText + interim).trim());
        armSilenceTimer();
      };

      rec.onerror = (ev) => {
        // "no-speech" and "aborted" are ordinary control flow, not failures:
        // the user simply didn't say anything, or we stopped them on purpose.
        if (ev.error === "no-speech" || ev.error === "aborted") {
          settle({ text: finalText.trim(), confidence: bestConfidence, durationMs: 0 });
          return;
        }
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          fail(
            new Error(
              "Microphone permission denied. On a phone this usually means the page isn't " +
                "served over HTTPS — see the HTTPS note in the README.",
            ),
          );
          return;
        }
        if (ev.error === "network") {
          fail(new Error("Speech recognition needs a network connection and couldn't reach it."));
          return;
        }
        fail(new Error(`Speech recognition failed: ${ev.error}`));
      };

      rec.onend = () => {
        const durationMs = speechStartedAt ? Math.round(performance.now() - speechStartedAt) : 0;
        settle({ text: finalText.trim(), confidence: bestConfidence, durationMs });
      };

      try {
        rec.start();
        armSilenceTimer();
      } catch (err) {
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  speak(text: string, opts: SpeakOptions): Promise<void> {
    if (!this.canSpeak) throw new SpeechUnsupportedError("Speech synthesis");
    if (!text.trim()) return Promise.resolve();

    return new Promise<void>((resolve) => {
      // Cancel anything mid-flight, or Chrome queues rather than replaces.
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = opts.lang;
      utterance.rate = opts.rate ?? 1;
      this.currentUtterance = utterance;

      const voice = this.pickVoice(opts.lang);
      if (voice) utterance.voice = voice;

      const done = () => {
        this.stopKeepAlive();
        if (this.currentUtterance === utterance) this.currentUtterance = null;
        resolve();
      };

      utterance.onstart = () => opts.onStart?.();
      utterance.onend = done;
      // Resolve on error too — a failed line should never wedge the conversation loop.
      utterance.onerror = done;

      window.speechSynthesis.speak(utterance);
      this.startKeepAlive();
    });
  }

  cancel(): void {
    this.stopKeepAlive();
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        /* already gone */
      }
      this.recognition = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    this.currentUtterance = null;
  }

  /**
   * Chrome silently pauses synthesis after roughly 15 seconds. Turns here are
   * one to three sentences so it rarely bites, but a scenario intro can run long.
   */
  private startKeepAlive(): void {
    this.stopKeepAlive();
    this.keepAlive = setInterval(() => {
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
        window.speechSynthesis.resume();
      }
    }, 10_000);
  }

  private stopKeepAlive(): void {
    if (this.keepAlive) {
      clearInterval(this.keepAlive);
      this.keepAlive = null;
    }
  }

  private pickVoice(lang: string): SpeechSynthesisVoice | undefined {
    const cached = this.voiceCache.get(lang);
    if (cached) return cached;

    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) return undefined; // not loaded yet; next call will find them

    const base = lang.split("-")[0];
    const exact = voices.filter((v) => v.lang.replace("_", "-") === lang);
    const sameLanguage = voices.filter((v) => v.lang.replace("_", "-").startsWith(base));
    const pool = exact.length ? exact : sameLanguage;
    if (!pool.length) return undefined;

    // Prefer a local voice: no network round-trip, so turn-taking stays snappy.
    const chosen = pool.find((v) => v.localService) ?? pool[0];
    this.voiceCache.set(lang, chosen);
    return chosen;
  }
}

/**
 * Voices populate asynchronously in Chrome. Await this once on mount so the
 * first spoken turn doesn't fall back to the default English voice.
 */
export function waitForVoices(timeoutMs = 2000): Promise<void> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();
  if (window.speechSynthesis.getVoices().length > 0) return Promise.resolve();

  return new Promise<void>((resolve) => {
    const timer = setTimeout(finish, timeoutMs);
    function finish() {
      clearTimeout(timer);
      window.speechSynthesis.removeEventListener("voiceschanged", finish);
      resolve();
    }
    window.speechSynthesis.addEventListener("voiceschanged", finish);
  });
}
