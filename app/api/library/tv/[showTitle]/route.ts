import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { requireActiveUser } from "@/lib/api-auth";
import { getTvShowDetailsForUser } from "@/lib/db";
import { getLibEtag, validateETag } from "@/lib/library-etag";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ showTitle: string }> }
) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/library/tv/[showTitle]", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const { showTitle: rawParam } = await params;
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawParam).trim();
    } catch {
      log.warn({ userId: user.id, status: 400, reason: "invalid_uri" }, "Invalid TV show parameter");
      return NextResponse.json({ error: "Invalid show identifier" }, { status: 400 });
    }
    const showIdentifier = /^\d+$/.test(decoded) ? Number(decoded) : decoded;

    const baseEtag = await getLibEtag(user.id);
    const showHash = createHash("md5")
      .update(`${String(showIdentifier)}:${baseEtag}`)
      .digest("hex");
    const etag = `W/"tvshow-${showHash}"`;

    const notModified = validateETag(request, etag);
    if (notModified) {
      log.debug(
        { userId: user.id, showIdentifier, status: 304, cacheHit: true, durationMs: elapsedMs(startedAt) },
        "TV show detail not modified"
      );
      return notModified;
    }

    const detail = await getTvShowDetailsForUser(user.id, showIdentifier);
    if (!detail) {
      log.warn(
        { userId: user.id, showIdentifier, status: 404, durationMs: elapsedMs(startedAt) },
        "TV show not found"
      );
      return NextResponse.json({ error: "Show not found" }, { status: 404 });
    }

    log.debug(
      {
        userId: user.id,
        mediaId: detail.show.media_id,
        seasonCount: detail.seasons.length,
        status: 200,
        cacheHit: false,
        durationMs: elapsedMs(startedAt),
      },
      "Served TV show detail"
    );

    return NextResponse.json(detail, {
      headers: {
        Etag: etag,
        "Cache-Control": "private, no-cache",
      },
    });
  } catch (error) {
    log.error(
      { err: error, status: 500, durationMs: elapsedMs(startedAt) },
      "TV show detail fetch failed"
    );
    return NextResponse.json(
      { error: "Failed to fetch TV show detail" },
      { status: 500 }
    );
  }
}
