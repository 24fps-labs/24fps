import { NextResponse } from "next/server";
import { z } from "zod";
import {
  findNextEpisodeForFile,
  getAccessibleFileForUser,
  getWatchedPosition,
} from "@/lib/db";
import { mintPlayToken } from "@/lib/crypto";
import { requireActivePlayToken } from "@/lib/api-auth";
import { getValidAccessToken, requestCdnLink } from "@/lib/torbox";
import { CdnQueueBusyError, enqueueCdnJob } from "@/lib/cdn-queue";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

const nextEpisodeSchema = z.object({
  token: z.string().min(1),
});

export async function POST(request: Request) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/next-episode", request);

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ status: 400, reason: "invalid_json" }, "Rejected next-episode request");
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = nextEpisodeSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ status: 400, reason: "validation_failed" }, "Rejected next-episode payload");
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { payload, user, errorResponse } = await requireActivePlayToken(parsed.data.token);
    if (errorResponse) return errorResponse;

    const userLog = log.child({ userId: user.id, currentFileId: payload.fileId });

    const next = await findNextEpisodeForFile(payload.userId, payload.fileId);
    if (!next) {
      userLog.debug({ status: 200, durationMs: elapsedMs(startedAt) }, "No next episode found");
      return NextResponse.json({ next: null });
    }

    const accessibleNext = await getAccessibleFileForUser(next.file_id);
    if (!accessibleNext) {
      userLog.debug(
        { nextFileId: next.file_id, status: 200, durationMs: elapsedMs(startedAt) },
        "Next episode not accessible"
      );
      return NextResponse.json({ next: null });
    }

    let cdnUrl: string;
    try {
      cdnUrl = await enqueueCdnJob({
        userId: user.id,
        queueKey: accessibleNext.torboxAccountId,
        signal: request.signal,
        run: async (jobSignal) => {
          const accessToken = await getValidAccessToken(
            accessibleNext.torboxAccountId,
            jobSignal
          );
          return requestCdnLink(
            accessibleNext.torboxTorrentId,
            accessibleNext.torboxFileId,
            accessToken,
            jobSignal
          );
        },
      });
    } catch (e) {
      if (e instanceof CdnQueueBusyError) {
        userLog.warn(
          { nextFileId: accessibleNext.fileId, status: 409, durationMs: elapsedMs(startedAt) },
          "Next episode CDN queue busy"
        );
        return NextResponse.json({ error: e.message }, { status: 409 });
      }
      userLog.warn(
        { err: e, nextFileId: accessibleNext.fileId, status: 400, durationMs: elapsedMs(startedAt) },
        "Failed to mint next episode CDN link"
      );
      const message =
        e instanceof Error && e.message ? e.message : "Failed to generate CDN link";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const playToken = mintPlayToken({
      userId: user.id,
      sessionVersion: user.sessionVersion,
      fileId: accessibleNext.fileId,
    });

    let startTime = "00:00";
    const watched = await getWatchedPosition(user.id, accessibleNext.fileId);
    if (watched) {
      const position = Number(watched.position_seconds ?? 0);
      const duration =
        watched.duration_seconds == null ? null : Number(watched.duration_seconds);
      const completed = Boolean(watched.completed);
      if (
        !completed &&
        position > 0 &&
        duration != null &&
        duration > 0 &&
        position < duration - 10
      ) {
        startTime = String(Math.floor(position));
      }
    }

    const episode: Record<string, unknown> = {
      url: cdnUrl,
      token: playToken,
      startTime,
      season_number: next.season_number,
      episode_number: next.episode_number,
      filename: next.filename,
    };
    if (next.episode_title) episode.episode_title = next.episode_title;

    userLog.info(
      {
        nextFileId: accessibleNext.fileId,
        season: next.season_number,
        episode: next.episode_number,
        status: 200,
        durationMs: elapsedMs(startedAt),
      },
      "Resolved next episode"
    );

    return NextResponse.json({ next: episode });
  } catch (error) {
    log.error(
      { err: error, status: 500, durationMs: elapsedMs(startedAt) },
      "Next episode resolution failed"
    );
    return NextResponse.json(
      { error: "Failed to resolve next episode" },
      { status: 500 }
    );
  }
}
