"use client";

/**
 * Minimal SSE reader over fetch.
 *
 * EventSource can't POST, and we need to send the conversation history, so we
 * parse the stream ourselves.
 */
export async function readSSE(
  response: Response,
  handlers: Record<string, (data: unknown) => void>,
  signal?: AbortSignal,
): Promise<void> {
  if (!response.body) throw new Error("Response had no body to stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const abort = () => reader.cancel().catch(() => {});
  signal?.addEventListener("abort", abort, { once: true });

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Frames are separated by a blank line.
      let split: number;
      while ((split = buffer.indexOf("\n\n")) !== -1) {
        const frame = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);

        let event = "message";
        const dataLines: string[] = [];
        for (const line of frame.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;

        const handler = handlers[event];
        if (!handler) continue;
        try {
          handler(JSON.parse(dataLines.join("\n")));
        } catch {
          // A malformed frame shouldn't kill the stream.
        }
      }
    }
  } finally {
    signal?.removeEventListener("abort", abort);
    reader.releaseLock();
  }
}
