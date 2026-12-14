import { dueCards, dueCount, grade, ratingFromSpokenAnswer, Rating, undoReview, type Grade } from "@/lib/srs";
import { getProfile, createSession, endSession } from "@/lib/store";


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
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    cardId?: number;
    said?: string;
    target?: string;
    elapsedMs?: number;
    sessionId?: number | null;
    /** Set when you override the automatic grade by tapping a button. */
    manualRating?: number;
    /** An earlier grade of this card to take back first (re-grade or retry). */
    replaceReviewId?: number;
    /** A second try after the answer was shown: capped at Hard, so it still comes back soon. */
    retry?: boolean;
  } | null;

  if (!body?.cardId || !body.target) {
    return Response.json({ error: "cardId and target required" }, { status: 400 });
  }

  if (body.replaceReviewId) undoReview(body.replaceReviewId);

  let rating: Grade =
    body.manualRating && body.manualRating >= 1 && body.manualRating <= 4
      ? (body.manualRating as Grade)
      : ratingFromSpokenAnswer(body.said ?? "", body.target);
  if (body.retry && !body.manualRating) rating = Math.min(rating, Rating.Hard) as Grade;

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

/** Take back a grade (going back to an earlier card). */
export async function DELETE(req: Request) {
  const { reviewId } = (await req.json()) as { reviewId?: number };
  if (reviewId) undoReview(reviewId);
  return Response.json({ ok: true });
}

/** Close out a review session. */
export async function PATCH(req: Request) {
  const { sessionId, durationS = 0, speakingS = 0 } = (await req.json()) as {
    sessionId: number;
    durationS?: number;
    speakingS?: number;
  };
  if (sessionId) endSession(sessionId, { durationS, speakingS });
  return Response.json({ ok: true });
}
