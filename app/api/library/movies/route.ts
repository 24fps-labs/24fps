import { NextResponse, NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/api-auth";
import { getMoviesForUser } from "@/lib/db";
import { getLibEtag, validateETag } from "@/lib/library-etag";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/library/movies", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const etag = await getLibEtag(user.id);
    const notModified = validateETag(request, etag);
    if (notModified) {
      log.debug(
        { userId: user.id, status: 304, cacheHit: true, durationMs: elapsedMs(startedAt) },
        "Movies catalog not modified"
      );
      return notModified;
    }

    const items = await getMoviesForUser(user.id);
    log.debug(
      { userId: user.id, status: 200, count: items.length, cacheHit: false, durationMs: elapsedMs(startedAt) },
      "Served curated movies catalog"
    );

    return NextResponse.json(
      { items },
      {
        headers: {
          Etag: etag,
          "Cache-Control": "private, no-cache",
        },
      }
    );
  } catch (error) {
    log.error({ err: error, status: 500, durationMs: elapsedMs(startedAt) }, "Movies fetch failed");
    return NextResponse.json({ error: "Failed to fetch movies" }, { status: 500 });
  }
}
