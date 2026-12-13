import { NextRequest } from "next/server";
import { dueCards, dueCount, grade, ratingFromSpokenAnswer, Rating, type Grade } from "@/lib/srs";
import { getProfile, createSession, endSession } from "@/lib/store";

export const runtime = "nodejs";

/** Fetch the current due queue. */
export async function GET() {
  const profile = getProfile();
  const cards = dueCards(profile.lang, 20);
  const sessionId = cards.length ? createSession({ lang: profile.lang, mode: "review" }) : null;
  return Response.json({ cards, remaining: dueCount(profile.lang), sessionId });
}

/**
 * Grade one spoken answer.
 *
 * Grading happens server-side so the rating rule lives in one place and can be
 * tuned without shipping new client code.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    cardId?: number;
    said?: string;
    target?: string;
    elapsedMs?: number;
    sessionId?: number | null;
    /** Set when you override the automatic grade by tapping a button. */
    manualRating?: number;
  } | null;

  if (!body?.cardId || !body.target) {
    return Response.json({ error: "cardId and target required" }, { status: 400 });
  }

  const rating: Grade =
    body.manualRating && body.manualRating >= 1 && body.manualRating <= 4
      ? (body.manualRating as Grade)
      : ratingFromSpokenAnswer(body.said ?? "", body.target);

  const result = grade(body.cardId, rating, {
    transcript: body.said,
    elapsedMs: body.elapsedMs,
    sessionId: body.sessionId ?? null,
  });

  const profile = getProfile();
  return Response.json({
    rating,
    ratingLabel: Rating[rating],
    ...result,
    remaining: dueCount(profile.lang),
  });
}

/** Close out a review session. */
export async function PATCH(req: NextRequest) {
  const { sessionId, durationS = 0, speakingS = 0 } = (await req.json()) as {
    sessionId: number;
    durationS?: number;
    speakingS?: number;
  };
  if (sessionId) endSession(sessionId, { durationS, speakingS });
  return Response.json({ ok: true });
}
