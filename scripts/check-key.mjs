// Verify the Anthropic API key works before building anything on top of it.
//   npm run check-key
import Anthropic from "@anthropic-ai/sdk";
import { readFileSync, existsSync } from "node:fs";

// Next loads .env.local automatically; a bare node script does not.
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

if (!process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY.startsWith("sk-ant-...")) {
  console.error("No ANTHROPIC_API_KEY found.");
  console.error("");
  console.error("  1. Get a key at https://console.anthropic.com/settings/keys");
  console.error("     (you'll need to add a payment method under Billing first)");
  console.error("  2. cp .env.local.example .env.local");
  console.error("  3. Paste the key into .env.local");
  process.exit(1);
}

const client = new Anthropic();

try {
  const res = await client.messages.create({
    model: "claude-opus-5",
    max_tokens: 64,
    system: "Reply in French only.",
    messages: [{ role: "user", content: "Dis bonjour en une phrase courte." }],
  });

  const text = res.content.find((b) => b.type === "text")?.text ?? "(no text)";
  console.log("API key works.");
  console.log(`Model:  ${res.model}`);
  console.log(`Reply:  ${text}`);
  console.log(`Tokens: ${res.usage.input_tokens} in / ${res.usage.output_tokens} out`);
} catch (err) {
  if (err instanceof Anthropic.AuthenticationError) {
    console.error("Key rejected. Check that it's copied in full and not revoked.");
  } else if (err instanceof Anthropic.PermissionDeniedError) {
    console.error("Key is valid but lacks access. Check Billing has a payment method.");
  } else if (err instanceof Anthropic.APIConnectionError) {
    console.error("Could not reach the API. Check your network.");
  } else {
    console.error("Failed:", err instanceof Error ? err.message : err);
  }
  process.exit(1);
}
