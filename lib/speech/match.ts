/**
 * Matching a single spoken word against what the recognizer heard.
 *
 * Dictation is built for sentences. Given one word it often returns a
 * homophone or a near miss ("vingt" for "vin", "Anne" for "âne", "c'est" for
 * "ses"), so an exact string match tells you about the recognizer, not your
 * pronunciation. These helpers judge by sound where the spelling can't.
 */

export function fold(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export function tokens(s: string): string[] {
  return fold(s)
    .replace(/['’]/g, " ")
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
}

/** Edit distance, small strings only. */
export function lev(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length];
}

/** A rough spelling-to-sound key, so homophones compare equal. */
export function soundKey(word: string, bcp47: string): string {
  let w = fold(word).replace(/[^a-z]/g, "");
  if (bcp47.startsWith("fr")) {
    w = w
      .replace(/(.)\1+/g, "$1")
      .replace(/^h/, "")
      .replace(/(eaux|eau|aux|au)/g, "o")
      .replace(/(gt|ent|es|s|t|d|x|z|p)$/, "") // silent endings
      .replace(/(?<=.)(s|t|g)$/, "") // a second one: "vingts", "c'est"
      .replace(/(er|ez|et|ai|ei)$/, "e")
      .replace(/(ai|ei)/g, "e")
      .replace(/qu/g, "k")
      .replace(/c(?=[eiy])/g, "s")
      .replace(/(c|q)/g, "k")
      .replace(/ph/g, "f")
      .replace(/gn/g, "n")
      .replace(/(ain|ein|im|in|yn)(?![aeiouy])/g, "1")
      .replace(/(am|an|em|en)(?![aeiouy])/g, "2")
      .replace(/(om|on)(?![aeiouy])/g, "3")
      .replace(/h/g, "")
      .replace(/(.)\1+/g, "$1");
  } else if (bcp47.startsWith("es")) {
    w = w
      .replace(/h/g, "")
      .replace(/v/g, "b")
      .replace(/z/g, "s")
      .replace(/c(?=[ei])/g, "s")
      .replace(/qu/g, "k")
      .replace(/c/g, "k")
      .replace(/ll/g, "y")
      .replace(/(.)\1+/g, "$1");
  }
  return w;
}

/**
 * Did they say the target? Exact words first, then same sound, then a
 * one-letter slip on longer words. Checks every guess the recognizer offered.
 */
export function soundsLike(heard: string | string[], target: string, bcp47: string): boolean {
  const want = tokens(target);
  if (!want.length) return false;
  const guesses = Array.isArray(heard) ? heard : [heard];
  return guesses.some((g) => {
    const got = tokens(g);
    if (!got.length) return false;
    const joined = got.join("");
    if (joined === want.join("") || soundKey(joined, bcp47) === soundKey(want.join(""), bcp47)) return true;
    return want.every((t) =>
      got.some(
        (h) =>
          h === t ||
          soundKey(h, bcp47) === soundKey(t, bcp47) ||
          (t.length >= 6 && h[0] === t[0] && lev(h, t) <= 1), // a one-letter slip on a long word
      ),
    );
  });
}

/**
 * Which of two close words was said. Exact match wins; otherwise the one whose
 * spelling and sound are clearly nearer. Null when it can't tell.
 */
export function closerOf(heard: string[], a: string, b: string, bcp47: string): "a" | "b" | null {
  let best: { side: "a" | "b"; d: number } | null = null;
  let tie = false;
  const A = fold(a);
  const B = fold(b);
  for (const g of heard) {
    for (const t of tokens(g)) {
      if (t === A && t !== B) return "a";
      if (t === B && t !== A) return "b";
      const da = Math.min(lev(t, A), lev(soundKey(t, bcp47), soundKey(a, bcp47)) + 0.5);
      const db = Math.min(lev(t, B), lev(soundKey(t, bcp47), soundKey(b, bcp47)) + 0.5);
      if (da === db) continue;
      const side = da < db ? "a" : "b";
      const d = Math.min(da, db);
      const limit = Math.max(1, Math.ceil((side === "a" ? A : B).length / 2));
      if (d > limit) continue;
      if (!best || d < best.d) {
        best = { side, d };
        tie = false;
      } else if (d === best.d && side !== best.side) tie = true;
    }
  }
  return best && !tie ? best.side : null;
}
