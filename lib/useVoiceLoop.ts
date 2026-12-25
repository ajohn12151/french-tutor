"use client";

import { apiFetch } from "@/lib/api";
import { useCallback, useRef, useState } from "react";
import { getSpeech } from "./speech";
import { readSSE } from "./sse";

/**
 * The hands-free turn-taking loop, shared by conversation and placement.
 *
 * The one rule this whole file exists to enforce: the microphone must not open
 * until the tutor's audio has completely finished. Otherwise the recognizer
 * hears the tutor and transcribes it as the learner, which corrupts both the
 * conversation and the analysis that runs on it afterwards.
 */

/** Stands for a turn where the learner said nothing; the tutor and the scorer both read it. */
export const SILENCE = "(silence)";

export type Phase = "idle" | "tutor" | "listening" | "thinking" | "paused" | "error";

export interface Turn {
  role: "learner" | "tutor";
  text: string;
  at: string;
}

export interface ScenarioFraming {
  title: string;
  goal: string;
  seedPrompt: string;
}

export interface VoiceLoopOptions {
  lang: string;
  /** Called after each learner turn. Return false to end the loop. */
  shouldContinue?: (turns: Turn[]) => boolean;
  /** Silence before we decide the learner's turn is over. */
  silenceTimeoutMs?: number;
  /**
   * What a turn with nothing said does. "stop" (default) pauses the loop;
   * "continue" tells the tutor and moves on, up to two silent turns in a row
   * (placement: not knowing is an answer too).
   */
  onSilence?: "stop" | "continue";
}

export function useVoiceLoop(opts: VoiceLoopOptions) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [speakingMs, setSpeakingMs] = useState(0);

  // Refs because the async loop reads these inside closures that would
  // otherwise capture stale state.
  const turnsRef = useRef<Turn[]>([]);
  const runningRef = useRef(false);
  const speakingMsRef = useRef(0);
  const sessionIdRef = useRef<number | null>(null);
  const scenarioRef = useRef<ScenarioFraming | null>(null);

  const pushTurn = useCallback((turn: Turn) => {
    turnsRef.current = [...turnsRef.current, turn];
    setTurns(turnsRef.current);
  }, []);

  /** Stream one tutor turn, speaking each sentence as it arrives. */
  const tutorTurn = useCallback(
    async (utterance: string, opening: boolean) => {
      setPhase("thinking");
      setInterim("");

      const res = await apiFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          utterance,
          history: turnsRef.current,
          scenario: scenarioRef.current,
          opening,
        }),
      });

      if (!res.ok) {
        const detail = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(detail.error ?? `Tutor request failed (${res.status})`);
      }

      // Sentences play in order while later ones are still generating. `chain`
      // serializes playback without blocking the stream reader.
      let chain: Promise<void> = Promise.resolve();
      let accumulated = "";
      let streamError: string | null = null;
      const speech = getSpeech();

      await readSSE(res, {
        sentence: (data) => {
          const { text } = data as { text: string };
          if (!text) return;
          accumulated = accumulated ? `${accumulated} ${text}` : text;
          setPhase("tutor");
          // Show text as it's spoken so you can read along when a word doesn't
          // land by ear.
          const streaming: Turn = { role: "tutor", text: accumulated, at: "streaming" };
          const prev = turnsRef.current;
          const last = prev[prev.length - 1];
          turnsRef.current =
            last?.role === "tutor" && last.at === "streaming"
              ? [...prev.slice(0, -1), streaming]
              : [...prev, streaming];
          setTurns(turnsRef.current);

          speech.prepare?.(text, { lang: opts.lang }); // generate now, play when its turn comes
          chain = chain.then(() =>
            runningRef.current ? speech.speak(text, { lang: opts.lang }) : Promise.resolve(),
          );
        },
        done: (data) => {
          const { text } = data as { text: string };
          const finalTurn: Turn = { role: "tutor", text, at: new Date().toISOString() };
          const prev = turnsRef.current;
          const last = prev[prev.length - 1];
          turnsRef.current =
            last?.role === "tutor" && last.at === "streaming"
              ? [...prev.slice(0, -1), finalTurn]
              : [...prev, finalTurn];
          setTurns(turnsRef.current);
        },
        error: (data) => {
          streamError = (data as { message: string }).message;
        },
      });

      await chain; // audio fully finished before we return
      if (streamError) throw new Error(streamError);
    },
    [opts.lang],
  );

  /** Open the mic and wait for a complete learner utterance. */
  const learnerTurn = useCallback(async (): Promise<string> => {
    setPhase("listening");
    setInterim("");

    const result = await getSpeech().listen({
      lang: opts.lang,
      onPartial: setInterim,
      silenceTimeoutMs: opts.silenceTimeoutMs ?? 2500,
    });

    setInterim("");
    speakingMsRef.current += result.durationMs;
    setSpeakingMs(speakingMsRef.current);

    const text = result.text.trim();
    if (text) {
      pushTurn({ role: "learner", text, at: new Date().toISOString() });
    }
    return text;
  }, [opts.lang, opts.silenceTimeoutMs, pushTurn]);

  const start = useCallback(
    async (config: {
      sessionId: number;
      scenario: ScenarioFraming | null;
      opening: boolean;
    }) => {
      sessionIdRef.current = config.sessionId;
      scenarioRef.current = config.scenario;
      runningRef.current = true;
      setError(null);

      try {
        if (config.opening) await tutorTurn("", true);
        let silentRuns = 0;

        while (runningRef.current) {
          const said = await learnerTurn();
          if (!runningRef.current) break;

          if (!said) {
            silentRuns++;
            if (opts.onSilence === "continue" && silentRuns < 3) {
              pushTurn({ role: "learner", text: SILENCE, at: new Date().toISOString() });
              await tutorTurn(SILENCE, false);
              continue;
            }
            // Silence. Stop rather than spinning on an empty microphone.
            runningRef.current = false;
            setPhase("paused");
            return;
          }
          silentRuns = 0;

          if (opts.shouldContinue && !opts.shouldContinue(turnsRef.current)) {
            runningRef.current = false;
            setPhase("paused");
            return;
          }

          await tutorTurn(said, false);
        }
      } catch (err) {
        runningRef.current = false;
        setError(err instanceof Error ? err.message : "Something went wrong.");
        setPhase("error");
      }
    },
    [tutorTurn, learnerTurn, opts],
  );

  const stop = useCallback(() => {
    runningRef.current = false;
    getSpeech().cancel();
    setInterim("");
    setPhase("paused");
  }, []);

  /** The learner says they've finished their turn (the "I'm done" button). */
  const finishTurn = useCallback(() => getSpeech().finish?.(), []);

  const resume = useCallback(async () => {
    if (sessionIdRef.current === null) return;
    await start({
      sessionId: sessionIdRef.current,
      scenario: scenarioRef.current,
      opening: turnsRef.current.length === 0,
    });
  }, [start]);

  return {
    phase,
    turns,
    interim,
    error,
    speakingMs,
    isRunning: () => runningRef.current,
    start,
    stop,
    resume,
    finishTurn,
    setError,
  };
}
