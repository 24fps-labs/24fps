import { NextResponse, NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/api-auth";
import { getTvShowsForUser } from "@/lib/db";
import { getLibEtag, validateETag } from "@/lib/library-etag";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/library/tv", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const etag = await getLibEtag(user.id);
    const notModified = validateETag(request, etag);
    if (notModified) {
      log.debug(
        { userId: user.id, status: 304, cacheHit: true, durationMs: elapsedMs(startedAt) },
        "TV shows catalog not modified"
      );
      return notModified;
    }

    const shows = await getTvShowsForUser();
    log.debug(
      { userId: user.id, status: 200, count: shows.length, cacheHit: false, durationMs: elapsedMs(startedAt) },
      "Served curated TV shows catalog"
    );

    return NextResponse.json(
      { shows },
      {
        headers: {
          Etag: etag,
          "Cache-Control": "private, no-cache",
        },
      }
    );
  } catch (error) {
    log.error({ err: error, status: 500, durationMs: elapsedMs(startedAt) }, "TV shows fetch failed");
    return NextResponse.json({ error: "Failed to fetch TV shows" }, { status: 500 });
  }
}
