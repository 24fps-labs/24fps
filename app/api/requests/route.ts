import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveUser } from "@/lib/api-auth";
import { MEDIA_CATALOG_TYPES } from "@/lib/db/index";
import { createOrVoteMediaRequest, getMediaRequestsForUser } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  tmdb_id: z.number().int().positive(),
  media_type: z.enum(MEDIA_CATALOG_TYPES),
  title: z.string().trim().min(1, "Title is required").max(300),
  year: z.string().trim().max(10).nullable().optional(),
  poster_url: z.string().trim().max(500).nullable().optional(),
  backdrop_url: z.string().trim().max(500).nullable().optional(),
  overview: z.string().trim().max(4000).nullable().optional(),
  user_note: z.string().trim().max(500).nullable().optional(),
});

export async function GET(request?: Request) {
  const log = createRouteLogger("/api/requests", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const requests = await getMediaRequestsForUser(user.id);
    log.debug({ userId: user.id, count: requests.length, status: 200 }, "Listed media requests");
    return NextResponse.json({ requests });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Media requests fetch failed");
    return NextResponse.json({ error: "Failed to load media requests" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const log = createRouteLogger("/api/requests", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ userId: user.id, status: 400, reason: "invalid_json" }, "Rejected media request");
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ userId: user.id, status: 400, reason: "validation_failed" }, "Rejected media request payload");
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const result = await createOrVoteMediaRequest({
      userId: user.id,
      tmdbId: d.tmdb_id,
      mediaType: d.media_type,
      title: d.title,
      year: d.year ?? null,
      posterUrl: d.poster_url ?? null,
      backdropUrl: d.backdrop_url ?? null,
      overview: d.overview ?? null,
      userNote: d.user_note ?? null,
    });

    if (result.outcome === "in_library") {
      log.info(
        {
          userId: user.id,
          tmdbId: d.tmdb_id,
          mediaType: d.media_type,
          mediaId: result.mediaId,
          outcome: "in_library",
          status: 200,
        },
        "Media request already present in library"
      );
      return NextResponse.json({
        success: true,
        outcome: "in_library",
        media_id: result.mediaId,
        message: "This title is already available in the library",
      });
    }

    const status = result.outcome === "created" ? 201 : 200;
    log.info(
      {
        userId: user.id,
        requestId: result.request.id,
        tmdbId: d.tmdb_id,
        mediaType: d.media_type,
        outcome: result.outcome,
        voteCount: result.voteCount,
        status,
      },
      "Processed media request"
    );

    return NextResponse.json(
      {
        success: true,
        outcome: result.outcome,
        request: result.request,
        vote_count: result.voteCount,
      },
      { status }
    );
  } catch (error) {
    log.error({ err: error, status: 500 }, "Media request submission failed");
    return NextResponse.json({ error: "Failed to submit media request" }, { status: 500 });
  }
}
