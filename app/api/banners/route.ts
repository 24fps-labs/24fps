import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/api-auth";
import { getFeaturedBannersForUser } from "@/lib/db";
import { getBannersEtag, validateETag } from "@/lib/library-etag";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/banners", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const etag = await getBannersEtag();
    const notModified = validateETag(request, etag);
    if (notModified) {
      return notModified;
    }

    const banners = await getFeaturedBannersForUser();
    log.debug(
      { userId: user.id, count: banners.length, status: 200, durationMs: elapsedMs(startedAt) },
      "Served featured banners"
    );

    return NextResponse.json(
      { banners },
      {
        headers: {
          Etag: etag,
          "Cache-Control": "private, no-cache",
        },
      }
    );
  } catch (error) {
    log.error(
      { err: error, status: 500, durationMs: elapsedMs(startedAt) },
      "Featured banners fetch failed"
    );
    return NextResponse.json({ error: "Failed to fetch banners" }, { status: 500 });
  }
}
