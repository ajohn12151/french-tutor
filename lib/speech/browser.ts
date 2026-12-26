"use client";

import {
  SpeechUnsupportedError,
  type ListenOptions,
  type SpeakOptions,
  type SpeechProvider,
  type Transcript,
} from "./types";
import { recordedUrls } from "./audio";
import { cancelWhisper, finishWhisper, listenWhisper, setAudioSession, unlockWhisperAudio } from "./whisper";
import { hasPiperVoice, preloadVoice, resetVoice, synthesize, voiceState } from "./piper";

let speechUnlocked = false;
let playerUnlocked = false;
/**
 * One audio element for every line the app plays, clips and generated speech
 * alike. iPhone Safari lets an element play by itself (a reply arriving, Talk's
 * next turn) only once a tap has started that same element, so unlockAudio()
 * plays a moment of silence on it. Media elements also ignore the silent switch.
 */
let sharedPlayer: HTMLAudioElement | null = null;
function player(): HTMLAudioElement {
  if (!sharedPlayer) {
    sharedPlayer = new Audio();
    sharedPlayer.preload = "auto";
    (sharedPlayer as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
  }
  return sharedPlayer;
}
// 0.05 s of silence, 8 kHz 8-bit mono WAV.
const SILENCE =
  "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";
/**
 * Call from inside a tap. iPhone Safari only allows audio that a tap started:
 * this resumes the mic's AudioContext, primes the clip player and speech
 * synthesis with a silent first use, and asks for "playback" audio so the
 * silent switch doesn't mute the tutor. Later audio started by the app itself
 * (Talk reopening the mic, a reply arriving) then works too.
 */
/**
 * True while Apple's recognizer has the mic. Safari applies the page's audio
 * session type even during recording: left on "playback", the mic records
 * silence. So the mic sets "play-and-record" while open and nothing else may
 * switch it back until it closes.
 */
let micOpen = false;

export function unlockAudio(): void {
  if (typeof window === "undefined") return;
  if (!micOpen) setAudioSession("playback");
  unlockWhisperAudio();
  if (!playerUnlocked) {
    const el = player();
    if (el.paused) {
      el.src = SILENCE;
      el.play().then(
        () => (playerUnlocked = true),
        () => {},
      );
    }
  }
  if (!speechUnlocked && "speechSynthesis" in window) {
    speechUnlocked = true;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }
}

/** Splits a reply into sentences, keeping very short ones ("Oui !") with the next. */
export function splitSentences(text: string): string[] {
  const raw = text.match(/[^.!?…]+(?:[.!?…]+["»”)]*|$)\s*/g) ?? [text];
  const out: string[] = [];
  for (const piece of raw.map((p) => p.trim()).filter(Boolean)) {
    const prev = out[out.length - 1];
    if (prev !== undefined && prev.length < 12) out[out.length - 1] = `${prev} ${piece}`;
    else out.push(piece);
  }
  return out.length ? out : [text];
}

/** Tell the screen Echo's voice failed, so it can say so instead of going quiet. */
export function voiceProblem(message: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("tutor-voice-problem", { detail: message }));
}

export const isIOSDevice = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * Words a sentence doesn't end on: articles, prepositions, conjunctions and
 * subject pronouns. When the last word heard is one of these, the learner is
 * mid-sentence, so the turn waits longer before it ends.
 */
const DANGLING: Record<string, Set<string>> = {
  fr: new Set(
    "et mais ou donc car parce que qu qui quand si comme le la les l un une des du de d au aux à en dans sur sous avec pour par sans chez vers je j tu il elle on nous vous ils elles ce c ça mon ma mes ton ta tes son sa ses notre votre leur leurs très plus moins est suis ai a euh".split(" "),
  ),
  es: new Set(
    "y e pero o u porque que quien cuando si como el la los las lo un una unos unas de del al a en con por para sin sobre entre hacia yo tú él ella nosotros vosotros ellos ellas mi mis tu tus su sus muy más menos es soy estoy he ha eh este".split(" "),
  ),
};

export function endsMidSentence(text: string, bcp47: string): boolean {
  const words = text.toLowerCase().normalize("NFC").match(/[\p{L}]+/gu);
  if (!words?.length) return false;
  return DANGLING[bcp47.split("-")[0]]?.has(words[words.length - 1]) ?? false;
}

/** Longest a single turn may keep the mic open. */
const MAX_LISTEN_MS = 45_000;

/** Which recognizer the mic uses: Whisper in the browser (accurate) or the phone's own. */
export const MIC_ENGINE_KEY = "tutor.micEngine";
/** Set when Whisper couldn't load on this device: the mic falls back to the browser's recognizer. */
export const WHISPER_FAILED_KEY = "tutor.whisperFailed";
export type MicEngine = "whisper" | "phone";
export function micEngine(): MicEngine {
  if (typeof window === "undefined") return "whisper";
  const saved = localStorage.getItem(MIC_ENGINE_KEY);
  const hasPhone = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const canWhisper = typeof navigator.mediaDevices?.getUserMedia === "function";
  // iPhone: always Apple's recognizer (Siri dictation). It's far more accurate in
  // French and Spanish than the Whisper model an iPhone can fit, and running
  // Whisper beside Echo's voice ran the page out of memory.
  if (hasPhone && isIOSDevice()) return "phone";
  if (saved === "whisper" && canWhisper) return "whisper";
  if (hasPhone && (saved === "phone" || localStorage.getItem(WHISPER_FAILED_KEY))) return "phone";
  return canWhisper ? "whisper" : "phone";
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
  private finishRecognition: (() => void) | null = null;
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private voiceCache = new Map<string, SpeechSynthesisVoice>();
  private keepAlive: ReturnType<typeof setInterval> | null = null;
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
      // One guess, as when Talk last worked well on iPhone. Single words are
      // matched by sound instead (lib/speech/match.ts).
      rec.maxAlternatives = 1;

      let finalText = ""; // this recognition session
      let earlier = ""; // sessions the browser ended on its own (see onend)
      const joined = () => [earlier, finalText].filter(Boolean).join(" ").trim();
      let bestConfidence = 0;
      const alternatives = new Set<string>();
      let finishing = false; // we asked it to stop: onend really means done
      let speechStartedAt = 0;
      let settled = false;
      let silenceTimer: ReturnType<typeof setTimeout> | null = null;

      const silenceMs = opts.silenceTimeoutMs ?? 2500;

      // A pause after "et", "mais", "je"... is someone thinking, not someone done.
      const pauseFor = () => (endsMidSentence(joined(), opts.lang) ? Math.max(silenceMs * 1.8, 4500) : silenceMs);
      const armSilenceTimer = (ms = pauseFor()) => {
        if (silenceTimer) clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
          // Turn is over. stop() lets pending results flush; abort() would drop them.
          finishing = true;
          try {
            rec.stop();
          } catch {
            /* already stopping */
          }
        }, ms);
      };

      const cleanup = () => {
        micOpen = false;
        setAudioSession("playback"); // Echo's voice back to full volume, silent switch ignored
        if (silenceTimer) clearTimeout(silenceTimer);
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.onspeechstart = null;
        if (this.recognition === rec) this.recognition = null;
        this.finishRecognition = null;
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
        // Rebuilt from the whole list every time: Safari re-sends earlier results
        // and flips them between interim and final, so appending only the new
        // ones (resultIndex onward) dropped or doubled words there.
        let all = "";
        for (let i = 0; i < ev.results.length; i++) {
          const result = ev.results[i];
          const piece = result[0].transcript.trim();
          if (piece) all = all ? `${all} ${piece}` : piece;
          if (result.isFinal) bestConfidence = Math.max(bestConfidence, result[0].confidence || 0);
          for (let k = 1; k < result.length; k++) {
            const alt = result[k]?.transcript.trim();
            if (alt) alternatives.add(alt);
          }
        }
        // A restarted session (see onend) starts a fresh list: keep what came before.
        finalText = all;
        if (!speechStartedAt) speechStartedAt = performance.now();
        opts.onPartial?.(joined());
        armSilenceTimer();
      };

      rec.onerror = (ev) => {
        // "no-speech" and "aborted" are ordinary control flow, not failures:
        // the user simply didn't say anything, or we stopped them on purpose.
        if (ev.error === "no-speech" || ev.error === "aborted") {
          if (ev.error === "no-speech" && !finishing && !joined()) return; // onend restarts it
          settle({ text: joined(), confidence: bestConfidence, durationMs: 0, alternatives: [...alternatives] });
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
        // iPhone ends recognition by itself after a short pause, often mid-thought.
        // Unless our own silence timer (or "I'm done") stopped it, carry on listening.
        if (!finishing && !settled && performance.now() - openedAt < MAX_LISTEN_MS) {
          earlier = joined();
          finalText = "";
          try {
            rec.start();
            return;
          } catch {
            /* can't restart: finish with what we have */
          }
        }
        const durationMs = speechStartedAt ? Math.round(performance.now() - speechStartedAt) : 0;
        settle({ text: joined(), confidence: bestConfidence, durationMs, alternatives: [...alternatives] });
      };
      this.finishRecognition = () => {
        finishing = true;
        try {
          rec.stop();
        } catch {
          /* already stopping */
        }
      };

      const openedAt = performance.now();
      // Open the mic the way Talk does, where it works: nothing playing, and the
      // session switched to recording a moment before the recognizer starts.
      // A tap can otherwise start it while a word is still playing on the same
      // audio session, and Safari then records nothing.
      micOpen = true;
      this.stopClips?.();
      player().pause();
      if ("speechSynthesis" in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
        window.speechSynthesis.cancel();
      }
      setAudioSession("play-and-record");
      setTimeout(() => {
        if (settled) return;
        if (this.recognition !== rec) {
          // cancelled before it started: Safari fires no events for that, so finish here
          settle({ text: "", confidence: 0, durationMs: 0 });
          return;
        }
        try {
          rec.start();
          armSilenceTimer(Math.max(silenceMs, 6000)); // time to start talking, not a pause mid-sentence
        } catch (err) {
          fail(err instanceof Error ? err : new Error(String(err)));
        }
      }, 150);
    });
  }

  async speak(text: string, opts: SpeakOptions): Promise<void> {
    if (!text.trim()) return;
    if (!micOpen) setAudioSession("playback");
    // Anything bundled plays from a pre-recorded file: works even when the
    // phone has no voice for the language.
    const urls = recordedUrls(opts.lang, text);
    if (urls) return this.playClips(urls, opts);
    // Everything else is spoken by the same voice, generated in the browser.
    // While it downloads the first time, a system voice fills in if the phone
    // has one; if not (most iPhones for French), wait for the download.
    if (hasPiperVoice(opts.lang)) {
      const state = voiceState(opts.lang);
      if (state.status !== "failed" && (state.status === "ready" || !this.hasRealVoiceFor(opts.lang))) {
        preloadVoice(opts.lang);
        const token = (this.speakToken = {});
        const parts = splitSentences(text);
        let played = 0;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            // Sentence by sentence: the first one plays while the rest are still being generated.
            const urls = parts.slice(played).map((t) => synthesize(opts.lang, t, opts.rate ?? 1));
            urls.forEach((u) => u.catch(() => {}));
            for (let i = 0; i < urls.length; i++) {
              const url = await urls[i];
              if (this.speakToken !== token) return; // cancelled while generating
              await this.playClips([url], { ...opts, rate: 1, onStart: played === 0 ? opts.onStart : undefined });
              played++;
              if (this.speakToken !== token) return;
            }
            return;
          } catch (err) {
            if (this.speakToken !== token) return;
            if (attempt === 0) {
              resetVoice(opts.lang); // a dead or stuck engine: start a fresh one and try again
              continue;
            }
            voiceProblem(`Echo's voice couldn't play (${err instanceof Error ? err.message : err}). Tap Echo to try again.`);
          }
        }
        if (!this.hasRealVoiceFor(opts.lang)) return; // no other voice to fall back on
      } else if (state.status !== "failed") {
        preloadVoice(opts.lang);
      }
    }
    return this.speakSystem(text, opts);
  }

  /** Set per generated line; cancel() clears it so a line still being generated never plays. */
  private speakToken: object | null = null;

  private speakSystem(text: string, opts: SpeakOptions): Promise<void> {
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

  /** Whether the app can speak this language: its own voice, or one on the device. */
  hasVoiceFor(lang: string): boolean {
    return hasPiperVoice(lang) || this.hasSystemVoiceFor(lang);
  }

  /** A system voice that is actually listed (not just "voices haven't loaded yet"). */
  private hasRealVoiceFor(lang: string): boolean {
    if (!this.canSpeak) return false;
    const base = lang.split("-")[0];
    return window.speechSynthesis.getVoices().some((v) => v.lang.replace("_", "-").startsWith(base));
  }

  /** Whether this device has any voice for the language (true while voices are still loading). */
  private hasSystemVoiceFor(lang: string): boolean {
    if (!this.canSpeak) return false;
    const voices = window.speechSynthesis.getVoices();
    const base = lang.split("-")[0];
    return voices.length === 0 || voices.some((v) => v.lang.replace("_", "-").startsWith(base));
  }

  private playClips(urls: string[], opts: SpeakOptions): Promise<void> {
    this.stopClips?.();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    const el = player();
    return new Promise<void>((resolve) => {
      let i = 0;
      let started = false;
      const finish = () => {
        el.onended = el.onerror = null;
        this.stopClips = null;
        resolve();
      };
      this.stopClips = () => {
        el.pause();
        finish();
      };
      const next = () => {
        if (i >= urls.length) return finish();
        el.src = urls[i++];
        el.playbackRate = opts.rate ?? 1;
        el.play().then(
          () => {
            if (!started) {
              started = true;
              opts.onStart?.();
            }
          },
          (err: unknown) => {
            // Blocked or failed: never wedge the caller, but say so instead of going quiet.
            const name = err instanceof Error ? err.name : "";
            voiceProblem(
              name === "NotAllowedError"
                ? "Your phone blocked Echo's voice until you tap. Tap Echo to hear it."
                : "Echo's voice couldn't play. Check that your phone isn't on silent with the volume down.",
            );
            finish();
          },
        );
      };
      el.onended = next;
      el.onerror = finish;
      next();
    });
  }

  /** End the learner's turn now and keep what they said (the "I'm done" button). */
  finish(): void {
    finishWhisper();
    this.finishRecognition?.();
  }

  /** Start generating a line now so it's ready when speak() reaches it. */
  prepare(text: string, opts: SpeakOptions): void {
    if (!text.trim() || recordedUrls(opts.lang, text) || !hasPiperVoice(opts.lang)) return;
    if (voiceState(opts.lang).status !== "ready" && this.hasRealVoiceFor(opts.lang)) return;
    for (const part of splitSentences(text)) synthesize(opts.lang, part, opts.rate ?? 1).catch(() => {});
  }

  cancel(): void {
    this.speakToken = null;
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
