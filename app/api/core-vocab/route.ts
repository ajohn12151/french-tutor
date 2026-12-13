import { getProfile } from "@/lib/store";
import { getPack } from "@/lib/languages";
import { ensureCoreDeck } from "@/lib/core-vocab";
import { coreMastery } from "@/lib/srs";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Current frequency-core deck size vs. mastered count. */
export async function GET() {
  const profile = getProfile();
  const { mastered, total } = coreMastery(profile.lang);
  return Response.json({ mastered, total });
}

/** Seed any missing frequency-core cards. Safe to call repeatedly — idempotent. */
export async function POST() {
  const profile = getProfile();
  const pack = getPack(profile.lang);

  try {
    const progress = await ensureCoreDeck(pack);
    return Response.json(progress);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to build the vocabulary deck." },
      { status: 500 },
    );
  }
}
