"use client";

import { availableLanguages } from "@/lib/languages";
import { activePack, setActiveLanguage } from "@/lib/store";

/** The masthead title doubles as the language switch. Each language keeps its own level and deck. */
export default function LanguagePicker({ onChange }: { onChange: () => void }) {
  return (
    <select
      className="language"
      aria-label="Language you are learning"
      value={activePack().code}
      onChange={(e) => {
        setActiveLanguage(e.target.value);
        onChange();
      }}
    >
      {availableLanguages().map((l) => (
        <option key={l.code} value={l.code}>
          {l.name}
        </option>
      ))}
    </select>
  );
}
