import { getProfile } from "@/lib/store";
import { introduceToday } from "@/lib/core-vocab";
import { coreMastery } from "@/lib/srs";

/**
 * Introduce today's new core words (idempotent) and report progress.
 * Everything comes from the bundled deck: no API key involved.
 */
export async function POST() {
  const { lang } = getProfile();
  return Response.json({ ...introduceToday(lang), mastered: coreMastery(lang).mastered });
}
