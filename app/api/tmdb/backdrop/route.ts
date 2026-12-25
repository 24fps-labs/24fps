import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/api-auth";
import { fetchTmdbMediaDetails } from "@/lib/tmdb";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

const HIT_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

interface CacheEntry {
  url: string | null;
  expiresAt: number;
}

const backdropCache = new Map<string, CacheEntry>();

function readCache(key: string): CacheEntry | null {
  const entry = backdropCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    backdropCache.delete(key);
    return null;
  }
  return entry;
}

function writeCache(key: string, url: string | null) {
  if (backdropCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = backdropCache.keys().next().value;
    if (oldestKey !== undefined) backdropCache.delete(oldestKey);
  }
  backdropCache.set(key, {
    url,
    expiresAt: Date.now() + (url ? HIT_TTL_MS : MISS_TTL_MS),
  });
}

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/tmdb/backdrop", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const tmdbIdRaw = request.nextUrl.searchParams.get("tmdbId")?.trim() || "";
    const typeParam = request.nextUrl.searchParams.get("type");
    if (!/^\d+$/.test(tmdbIdRaw) || (typeParam !== "movie" && typeParam !== "tv")) {
      return NextResponse.json({ error: "Invalid tmdbId or type" }, { status: 400 });
    }

    const tmdbId = Number(tmdbIdRaw);
    if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) {
      return NextResponse.json({ error: "Invalid tmdbId" }, { status: 400 });
    }

    const cacheKey = `${typeParam}:${tmdbId}`;
    const cached = readCache(cacheKey);
    if (cached) {
      return NextResponse.json(
        { backdrop_url: cached.url },
        { headers: { "Cache-Control": "private, max-age=3600" } }
      );
    }

    const details = await fetchTmdbMediaDetails(tmdbId, typeParam, request.signal);
    const backdropUrl = details?.backdropPath
      ? `https://image.tmdb.org/t/p/w1280${details.backdropPath}`
      : null;

    writeCache(cacheKey, backdropUrl);

    log.debug(
      {
        userId: user.id,
        tmdbId,
        mediaType: typeParam,
        found: Boolean(backdropUrl),
        status: 200,
        durationMs: elapsedMs(startedAt),
      },
      "Resolved TMDB backdrop"
    );

    return NextResponse.json(
      { backdrop_url: backdropUrl },
      { headers: { "Cache-Control": "private, max-age=3600" } }
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return NextResponse.json({ backdrop_url: null });
    }
    log.error(
      { err: error, status: 500, durationMs: elapsedMs(startedAt) },
      "TMDB backdrop fetch failed"
    );
    return NextResponse.json({ error: "Failed to fetch backdrop" }, { status: 500 });
  }
}
