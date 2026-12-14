"use client";

import { useState } from "react";
import Anthropic from "@anthropic-ai/sdk";
import {
  DEFAULT_MODEL,
  getApiKey,
  getModel,
  MODELS,
  saveSettings,
  type ModelId,
} from "@/lib/anthropic";

/**
 * Bring-your-own-key form, used on first run and in Settings. The key is
 * checked with a free models.retrieve call, then stored in this browser's
 * localStorage. It is only ever sent to api.anthropic.com.
 */
export default function KeySetup({ onDone }: { onDone: () => void }) {
  const [key, setKey] = useState(() => getApiKey() ?? "");
  const [model, setModel] = useState<ModelId>(
    () => getModel() ?? DEFAULT_MODEL,
  );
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
      }).models.retrieve(model);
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
            It&apos;s saved in this browser&apos;s local storage, and requests
            go straight from this page to api.anthropic.com. This site has no
            server code: nothing logs, stores or forwards your key, and your
            learning data stays on this device too. You can remove the key in
            Settings at any time.
          </p>
        </div>

        <div>
          <h2>Use Chrome, Edge or Safari</h2>
          <p>
            Speaking uses the browser&apos;s Web Speech API. It works in Chrome,
            Edge and Safari 14.5+ (desktop and mobile), but not in Firefox.
            Recognition runs on the browser vendor&apos;s servers, so you need
            to be online and allow the microphone.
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
          onChange={(e) => setModel(e.target.value as ModelId)}
        >
          {Object.entries(MODELS).map(([id, m]) => (
            <option key={id} value={id}>
              {m.label}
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
