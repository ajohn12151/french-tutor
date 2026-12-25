/**
 * The seam that lets the browser's free (but robotic) speech be swapped for
 * ElevenLabs/Deepgram without touching a single line of app logic.
 */

export interface Transcript {
  text: string;
  /** 0-1 where the engine reports it. Browser engines are optimistic; treat as a hint. */
  confidence: number;
  /** Milliseconds of actual speech, used for the "hours spoken" metric. */
  durationMs: number;
  /** Other readings the recognizer offered, where it gives them (single words mostly). */
  alternatives?: string[];
}

export interface ListenOptions {
  lang: string; // BCP-47, e.g. "fr-FR"
  /** Fires as interim results arrive, so the UI can show words appearing live. */
  onPartial?: (text: string) => void;
  /** Fires when the engine detects speech has started. */
  onSpeechStart?: () => void;
  /** Stop automatically after this much silence. */
  silenceTimeoutMs?: number;
}

export interface SpeakOptions {
  lang: string;
  /** 1 = normal. Decode mode uses ~1.25; beginners may want 0.85. */
  rate?: number;
  /** Fires when audio actually begins, for UI state. */
  onStart?: () => void;
}

export interface SpeechProvider {
  readonly name: string;
  /** False when the browser/platform can't do it, so the UI can explain why. */
  readonly canListen: boolean;
  readonly canSpeak: boolean;
  /** Whether the device has a voice for this language (true until voices have loaded). */
  hasVoiceFor(lang: string): boolean;

  listen(opts: ListenOptions): Promise<Transcript>;
  /** Resolves when playback finishes, so turn-taking can be sequenced. */
  speak(text: string, opts: SpeakOptions): Promise<void>;
  /** End the learner's turn now, keeping what they said. */
  finish?(): void;
  /** Start generating a line early so speak() can play it without a wait. */
  prepare?(text: string, opts: SpeakOptions): void;
  /** Abort whatever is in flight — used when the user interrupts. */
  cancel(): void;
}

export class SpeechUnsupportedError extends Error {
  constructor(what: string) {
    super(
      `${what} isn't available in this browser. Speech recognition needs Chrome, Edge, ` +
        `or Safari 14.5+, and the page must be served over HTTPS or localhost.`,
    );
    this.name = "SpeechUnsupportedError";
  }
}
