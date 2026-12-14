"use client";

import { useState } from "react";
import Anthropic from "@anthropic-ai/sdk";
import {
  getApiKey,
  getModel,
  getModelChoice,
  MODEL_CHOICES,
  saveSettings,
  type ModelChoice,
} from "@/lib/anthropic";

/**
 * Bring-your-own-key form, used on first run and in Settings. The key is
 * checked with a free models.retrieve call, then stored in this browser's
 * localStorage. It is only ever sent to api.anthropic.com.
 */
export default function KeySetup({ onDone }: { onDone: () => void }) {
  const [key, setKey] = useState(() => getApiKey() ?? "");
  const [model, setModel] = useState<ModelChoice>(() => getModelChoice());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const apiKey = key.trim();
    if (!apiKey) return;
    setChecking(true);
    setError(null);
    try {
      await new Anthropic({
        apiKey,
        dangerouslyAllowBrowser: true,
      }).models.retrieve(model === "mix" ? getModel("chat") : model);
      saveSettings({ apiKey, model });
      onDone();
    } catch (err) {
      setError(
        err instanceof Anthropic.AuthenticationError
          ? "That key was rejected. Check you copied all of it."
          : err instanceof Anthropic.NotFoundError
            ? "This key can't use that model. Try another one."
            : `Couldn't check the key: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setChecking(false);
    }
  }

  return (
    <form onSubmit={save}>
      <div className="notes">
        <div>
          <h2>Get a Claude API key</h2>
          <p>
            Sign in at{" "}
            <a
              href="https://console.anthropic.com/settings/keys"
              target="_blank"
              rel="noreferrer"
            >
              console.anthropic.com/settings/keys
            </a>
            , add billing, and create a key. A 10-minute conversation costs a
            few cents on Sonnet.
          </p>
        </div>

        <div>
          <h2>Your key stays in this browser</h2>
          <p>
            It&apos;s kept in this browser and sent only to api.anthropic.com. There&apos;s no server behind
            this site, so nothing logs or stores it. Your progress stays on this device too.
          </p>
        </div>

        <div>
          <h2>Use Chrome, Edge or Safari</h2>
          <p>
            Speaking uses the browser&apos;s Web Speech API: Chrome, Edge and Safari 14.5+, on desktop or
            phone. Not Firefox. You need to be online and allow the microphone.
          </p>
        </div>
      </div>

      <label className="field">
        <span>Claude API key</span>
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-ant-..."
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </label>

      <label className="field">
        <span>Model</span>
        <select
          value={model}
          onChange={(e) => setModel(e.target.value as ModelChoice)}
        >
          {Object.entries(MODEL_CHOICES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>

      {error && <div className="banner error">{error}</div>}

      <button
        className="primary"
        type="submit"
        disabled={checking || !key.trim()}
      >
        {checking ? "Checking…" : "Save and start"}
      </button>
    </form>
  );
}
