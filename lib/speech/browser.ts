"use client";

import {
  SpeechUnsupportedError,
  type ListenOptions,
  type SpeakOptions,
  type SpeechProvider,
  type Transcript,
} from "./types";
import { recordedUrls } from "./audio";
import { cancelWhisper, listenWhisper, setAudioSession, unlockWhisperAudio } from "./whisper";

let speechUnlocked = false;
/**
 * Call from inside a tap. iPhone Safari only allows audio that a tap started:
 * this resumes the mic's AudioContext, primes the clip player and speech
 * synthesis with a silent first use, and asks for "playback" audio so the
 * silent switch doesn't mute the tutor. Later audio started by the app itself
 * (Talk reopening the mic, a reply arriving) then works too.
 */
export function unlockAudio(): void {
  if (typeof window === "undefined") return;
  setAudioSession("playback");
  unlockWhisperAudio();
  if (!speechUnlocked && "speechSynthesis" in window) {
    speechUnlocked = true;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }
}

/** Which recognizer the mic uses: Whisper in the browser (accurate) or the phone's own. */
export const MIC_ENGINE_KEY = "tutor.micEngine";
/** Set when Whisper couldn't load on this device: the mic falls back to the browser's recognizer. */
export const WHISPER_FAILED_KEY = "tutor.whisperFailed";
export type MicEngine = "whisper" | "phone";
export function micEngine(): MicEngine {
  if (typeof window === "undefined") return "whisper";
  const saved = localStorage.getItem(MIC_ENGINE_KEY);
  const hasPhone = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  if (hasPhone && (saved === "phone" || localStorage.getItem(WHISPER_FAILED_KEY))) return "phone";
  return typeof navigator.mediaDevices?.getUserMedia === "function" ? "whisper" : "phone";
}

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
  /** One element, reused: iOS lets an element play again once a tap has started it. */
  private player: HTMLAudioElement | null = null;
  private stopClips: (() => void) | null = null;

  get canListen(): boolean {
    if (typeof window === "undefined") return false;
    return Boolean(
      typeof navigator.mediaDevices?.getUserMedia === "function" || window.SpeechRecognition || window.webkitSpeechRecognition,
    );
  }

  get canSpeak(): boolean {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  listen(opts: ListenOptions): Promise<Transcript> {
    if (micEngine() === "whisper") {
      return listenWhisper(opts).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        // Only "this device can't run it" errors switch engines; a network drop mid-download just fails this try.
        const cantRun = /out of memory|no available backend|webassembly|wasm/i.test(msg);
        if (!cantRun) throw err; // covers load failures and running out of memory mid-transcription
        localStorage.setItem(WHISPER_FAILED_KEY, msg);
        throw new Error(
          micEngine() === "phone"
            ? "This phone can't run the Whisper speech model, so the mic now uses the browser's own recognizer. Tap the mic and say it again."
            : `This browser can't run the Whisper speech model (${msg}).`,
        );
      });
    }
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
    if (!text.trim()) return Promise.resolve();
    setAudioSession("playback");
    // Anything bundled plays from a pre-recorded file: works even when the
    // phone has no voice for the language.
    const urls = recordedUrls(opts.lang, text);
    if (urls) return this.playClips(urls, opts);
    if (!this.canSpeak) throw new SpeechUnsupportedError("Speech synthesis");

    const synth = window.speechSynthesis;
    return new Promise<void>((resolve) => {
      // Cancel anything mid-flight, or Chrome queues rather than replaces. Only
      // when something is actually playing: cancel() immediately followed by
      // speak() silently drops the new line on Chrome for Android and Safari.
      if (synth.speaking || synth.pending) synth.cancel();
      // Safari can be left paused (after a backgrounded tab), which mutes everything.
      synth.resume();

      let started = false;
      let settled = false;
      const say = (withVoice: boolean) => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = opts.lang;
        utterance.rate = opts.rate ?? 1;
        const voice = withVoice ? this.pickVoice(opts.lang) : undefined;
        if (voice) utterance.voice = voice;
        // Held on the instance: an utterance that gets garbage-collected stops mid-word.
        this.currentUtterance = utterance;
        utterance.onstart = () => {
          started = true;
          opts.onStart?.();
        };
        // Only the current attempt may finish the line: cancelling the first
        // attempt fires its onerror, which must not end the retry.
        const finish = () => this.currentUtterance === utterance && done();
        utterance.onend = finish;
        // Resolve on error too — a failed line should never wedge the conversation loop.
        utterance.onerror = finish;
        synth.speak(utterance);
      };

      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        this.stopKeepAlive();
        this.currentUtterance = null;
        resolve();
      };

      say(true);
      // Some phones list a voice they then can't play: nothing starts and no error
      // fires. Retry once with the system's own voice for the language, then give up.
      const watchdog = setTimeout(() => {
        if (started || settled) return;
        synth.cancel();
        say(false);
        setTimeout(() => !started && done(), 4000);
      }, 1500);
      this.startKeepAlive();
    });
  }

  /** Whether this device has any voice for the language (true while voices are still loading). */
  hasVoiceFor(lang: string): boolean {
    if (!this.canSpeak) return false;
    const voices = window.speechSynthesis.getVoices();
    const base = lang.split("-")[0];
    return voices.length === 0 || voices.some((v) => v.lang.replace("_", "-").startsWith(base));
  }

  private playClips(urls: string[], opts: SpeakOptions): Promise<void> {
    this.stopClips?.();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    const player = (this.player ??= new Audio());
    return new Promise<void>((resolve) => {
      let i = 0;
      let started = false;
      const finish = () => {
        player.onended = player.onerror = null;
        this.stopClips = null;
        resolve();
      };
      this.stopClips = () => {
        player.pause();
        finish();
      };
      const next = () => {
        if (i >= urls.length) return finish();
        player.src = urls[i++];
        player.playbackRate = opts.rate ?? 1;
        player.play().then(
          () => {
            if (!started) {
              started = true;
              opts.onStart?.();
            }
          },
          finish, // blocked or failed: never wedge the caller
        );
      };
      player.onended = next;
      player.onerror = finish;
      next();
    });
  }

  cancel(): void {
    this.stopClips?.();
    cancelWhisper();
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
    // On Android, pause() ends the utterance instead of pausing it, so the
    // workaround would cut long lines short there. The bug is desktop-only anyway.
    if (/Android|iPhone|iPad/i.test(navigator.userAgent)) return;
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
