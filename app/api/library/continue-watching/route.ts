import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/api-auth";
import { getContinueWatching } from "@/lib/db";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request?: Request) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/library/continue-watching", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const items = await getContinueWatching(user.id, 10);
    log.debug(
      { userId: user.id, count: items.length, status: 200, durationMs: elapsedMs(startedAt) },
      "Fetched continue watching items"
    );

    return NextResponse.json({ items });
  } catch (error) {
    log.error(
      { err: error, status: 500, durationMs: elapsedMs(startedAt) },
      "Continue watching fetch failed"
    );
    return NextResponse.json(
      { error: "Failed to fetch continue watching" },
      { status: 500 }
    );
  }
}
