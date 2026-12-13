import { NextRequest } from "next/server";
import { getProfile, logImmersion, recentImmersionLogs, totalImmersionMinutes, type Comprehension } from "@/lib/store";
import { talkGate } from "@/lib/gate";

export const runtime = "nodejs";

const VALID: Comprehension[] = ["too_easy", "just_right", "too_hard"];

/** Current immersion totals and the Talk gate status. */
export async function GET() {
  const profile = getProfile();
  return Response.json({
    minutes: totalImmersionMinutes(profile.lang),
    recent: recentImmersionLogs(profile.lang),
    gate: talkGate(profile.lang),
  });
}

/** Log a chunk of external immersion (a show, a podcast, etc). */
export async function POST(req: NextRequest) {
  const { minutes, comprehension } = (await req.json().catch(() => ({}))) as {
    minutes?: number;
    comprehension?: Comprehension;
  };

  if (!minutes || minutes <= 0 || !comprehension || !VALID.includes(comprehension)) {
    return Response.json({ error: "minutes (>0) and comprehension are required." }, { status: 400 });
  }

  const profile = getProfile();
  logImmersion(profile.lang, minutes, comprehension);

  return Response.json({
    minutes: totalImmersionMinutes(profile.lang),
    gate: talkGate(profile.lang),
  });
}
