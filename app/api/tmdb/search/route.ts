import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/api-auth";
import { searchTmdbDirect } from "@/lib/tmdb";
import { getTmdbCatalogAndRequestStatus } from "@/lib/db";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/tmdb/search", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const query = request.nextUrl.searchParams.get("query")?.trim() || "";
    const typeParam = request.nextUrl.searchParams.get("type");
    const mediaType: "movie" | "tv" = typeParam === "tv" ? "tv" : "movie";

    if (query.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const tmdbResults = await searchTmdbDirect(query, mediaType, request.signal);
    const { inLibrary, requests } = await getTmdbCatalogAndRequestStatus(
      user.id,
      tmdbResults.map((r) => ({ tmdbId: r.id, mediaType: r.mediaType }))
    );

    const results = tmdbResults.map((r) => {
      const key = `${r.mediaType}:${r.id}`;
      return {
        tmdb_id: r.id,
        media_type: r.mediaType,
        title: r.title,
        year: r.year || null,
        poster_url: r.posterPath
          ? `https://image.tmdb.org/t/p/w500${r.posterPath}`
          : null,
        backdrop_url: r.backdropPath
          ? `https://image.tmdb.org/t/p/w1280${r.backdropPath}`
          : null,
        overview: r.overview,
        in_library_media_id: inLibrary.get(key) ?? null,
        existing_request: requests.get(key) ?? null,
      };
    });

    log.debug(
      {
        userId: user.id,
        mediaType,
        queryLength: query.length,
        resultCount: results.length,
        status: 200,
        durationMs: elapsedMs(startedAt),
      },
      "Completed TMDB search"
    );

    return NextResponse.json({ results });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return NextResponse.json({ results: [] });
    }
    log.error(
      { err: error, status: 500, durationMs: elapsedMs(startedAt) },
      "TMDB search API error"
    );
    return NextResponse.json({ error: "TMDB search failed" }, { status: 500 });
  }
}
