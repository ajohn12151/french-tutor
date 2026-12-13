import * as analyze from "./analyze";
import * as chat from "./chat";
import * as coreVocab from "./core-vocab";
import * as drill from "./drill";
import * as immersion from "./immersion";
import * as placement from "./placement";
import * as review from "./review";
import * as session from "./session";

/**
 * These used to be Next route handlers. They now run in the browser, against
 * the in-browser database, so nothing (the API key included) leaves the
 * device except the direct call to api.anthropic.com. Same Request/Response
 * shapes as before, so pages call apiFetch("/api/x") exactly as they did fetch.
 */
type Handler = (req: Request) => Promise<Response>;
const ROUTES: Record<string, Record<string, Handler>> = {
  analyze,
  chat,
  "core-vocab": coreVocab,
  drill,
  immersion,
  placement,
  review,
  session,
};

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const name = path.replace(/^\/api\//, "").split(/[?#]/)[0];
  const method = (init?.method ?? "GET").toUpperCase();
  const handler = ROUTES[name]?.[method];
  if (!handler) return Response.json({ error: `No handler for ${method} ${path}` }, { status: 404 });
  try {
    return await handler(new Request(new URL(path, location.origin), init));
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
