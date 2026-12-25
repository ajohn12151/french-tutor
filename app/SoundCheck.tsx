"use client";

import { useEffect, useState } from "react";
import { activePack } from "@/lib/store";
import {
  getSpeech,
  MIC_ENGINE_KEY,
  micEngine,
  WHISPER_FAILED_KEY,
  preloadWhisper,
  waitForVoices,
  whisperReady,
  type MicEngine,
} from "@/lib/speech";
import { preloadVoice } from "@/lib/speech/piper";

/**
 * Settings card that shows what this phone can actually do: plain audio,
 * text-to-speech voices and speech recognition. Each one fails for a
 * different reason, so test them separately.
 */
export default function SoundCheck() {
  const [info, setInfo] = useState<Record<string, string>>({});
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [engine, setEngine] = useState<MicEngine>("whisper");
  const [modelPct, setModelPct] = useState<number | null>(null);
  const [whisperFailed, setWhisperFailed] = useState<string | null>(null);

  useEffect(() => {
    setEngine(micEngine());
    setWhisperFailed(localStorage.getItem(WHISPER_FAILED_KEY));
    if (whisperReady()) setModelPct(100);
  }, []);

  function chooseEngine(e: MicEngine) {
    localStorage.setItem(MIC_ENGINE_KEY, e);
    // Picking Whisper again is also how you retry it after it failed to load.
    if (e === "whisper") localStorage.removeItem(WHISPER_FAILED_KEY);
    setWhisperFailed(localStorage.getItem(WHISPER_FAILED_KEY));
    setEngine(micEngine());
  }

  const download = () =>
    run("Downloading the speech model", async () => {
      await preloadWhisper((pct) => setModelPct(Math.round(pct)));
      setModelPct(100);
      return "Speech model ready. It stays on this device.";
    });
  const pack = activePack();
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

  useEffect(() => {
    void waitForVoices(3000).then(() => {
      const voices = typeof speechSynthesis === "undefined" ? [] : speechSynthesis.getVoices();
      const base = pack.bcp47.split("-")[0];
      const mine = voices.filter((v) => v.lang.replace("_", "-").startsWith(base));
      setInfo({
        Browser: browserName(),
        "Can speak": getSpeech().canSpeak ? "yes" : "no",
        "Voices on this phone": String(voices.length),
        [`Phone ${pack.name} voice`]: mine.length ? mine.map((v) => v.name).join(", ") : "none (Echo's own voice is used)",
        "Phone recognizer": window.SpeechRecognition || window.webkitSpeechRecognition ? "yes" : "no",
        "Secure page": window.isSecureContext ? "yes" : "no",
      });
    });
  }, [pack.bcp47, pack.name]);

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(true);
    setResult(`${label}…`);
    try {
      setResult(await fn());
    } catch (err) {
      setResult(`${label} failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  const beep = () =>
    run("Beep", async () => {
      const audio = new Audio(toneWav());
      await audio.play();
      return "Beep played. If you heard nothing, the phone's volume is down.";
    });

  const say = () =>
    run("Voice", async () => {
      let started = false;
      await getSpeech().speak(pack.code === "es" ? "Hola, ¿cómo estás?" : "Bonjour, comment ça va ?", {
        lang: pack.bcp47,
        onStart: () => (started = true),
      });
      return started
        ? "The recorded voice played. Lessons, sound pairs and review use these recordings."
        : "The recorded voice did not play. Tell me what the info lines above say.";
    });

  // A line that was never recorded, so it has to come from Echo's generated voice.
  const echo = () =>
    run("Echo's voice", async () => {
      let started = false;
      preloadVoice(pack.bcp47);
      await getSpeech().speak(
        pack.code === "es" ? "Esta frase no está grabada, la digo yo ahora mismo." : "Cette phrase n'est pas enregistrée, je la dis maintenant.",
        { lang: pack.bcp47, onStart: () => (started = true) },
      );
      return started
        ? "Echo's voice works. Talk, placement and the drills use it."
        : "Echo's voice did not play. Check the download note at the top of a lesson.";
    });

  const listen = () =>
    run("Listening, say something", async () => {
      const t = await getSpeech().listen({ lang: pack.bcp47, silenceTimeoutMs: 2000 });
      return t.text ? `Heard: "${t.text}"` : "The mic worked but heard nothing. Speak right after tapping.";
    });

  return (
    <div className="card" style={{ marginTop: 24 }}>
      <h2>Sound and mic check</h2>
      <dl className="checks">
        {Object.entries(info).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button className="ghost" onClick={beep} disabled={busy}>
          1. Beep
        </button>
        <button className="ghost" onClick={say} disabled={busy}>
          2. Voice
        </button>
        <button className="ghost" onClick={echo} disabled={busy}>
          3. Echo&apos;s voice
        </button>
        <button className="ghost" onClick={listen} disabled={busy}>
          4. Mic
        </button>
      </div>
      {result && <p style={{ marginTop: 10 }}>{result}</p>}

      {ios ? (
        <p style={{ marginTop: 16 }}>
          On iPhone the mic uses Apple&apos;s own recognizer, the same one as dictation. It&apos;s the most accurate
          option here, and it leaves the phone enough memory for Echo&apos;s voice.
        </p>
      ) : (
        <>
        <label style={{ display: "block", marginTop: 16 }}>
          Mic understands you with
          <select value={engine} onChange={(e) => chooseEngine(e.target.value as MicEngine)} style={{ display: "block", marginTop: 6 }}>
            <option value="phone">The browser&apos;s own recognizer (faster)</option>
            <option value="whisper">Whisper on this device (best on computers)</option>
          </select>
        </label>
        {whisperFailed && engine === "phone" && (
          <p style={{ marginTop: 8 }}>
            Whisper couldn&apos;t run on this device ({whisperFailed}), so the browser&apos;s recognizer is in use.{" "}
            <button className="ghost" onClick={() => chooseEngine("whisper")} disabled={busy}>
              Try Whisper again
            </button>
          </p>
        )}
        {engine === "whisper" && (
          <p style={{ marginTop: 8 }}>
            {modelPct === 100 ? (
              "Speech model downloaded."
            ) : (
              <>
                Whisper needs a one-time download of 40 to 77 MB (use Wi-Fi).{" "}
                <button className="ghost" onClick={download} disabled={busy}>
                  {modelPct === null ? "Download now" : `Downloading ${modelPct}%`}
                </button>
              </>
            )}
          </p>
        )}
        </>
      )}
    </div>
  );
}

function browserName(): string {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : "computer";
  const br = /CriOS/.test(ua)
    ? "Chrome"
    : /FxiOS|Firefox/.test(ua)
      ? "Firefox"
      : /EdgiOS|Edg\//.test(ua)
        ? "Edge"
        : /SamsungBrowser/.test(ua)
          ? "Samsung Internet"
          : /Chrome/.test(ua)
            ? "Chrome"
            : /Safari/.test(ua)
              ? "Safari"
              : "unknown";
  return `${br} on ${os}`;
}

/** A short 660 Hz tone as a WAV data URL: plays through an <audio> element, no network. */
function toneWav(): string {
  const rate = 22050;
  const n = Math.round(rate * 0.4);
  const buf = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  buf.setUint32(4, 36 + n * 2, true);
  str(8, "WAVEfmt ");
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true);
  buf.setUint32(28, rate * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  str(36, "data");
  buf.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, i / 400, (n - i) / 400);
    buf.setInt16(44 + i * 2, Math.sin((2 * Math.PI * 660 * i) / rate) * 12000 * fade, true);
  }
  let bin = "";
  new Uint8Array(buf.buffer).forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}
