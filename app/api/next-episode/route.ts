import { NextResponse } from "next/server";
import { z } from "zod";
import {
  findNextEpisodeForFile,
  getAccessibleFileForUser,
  getWatchedPosition,
} from "@/lib/db";
import { requireDaemonOrActiveUser } from "@/lib/api-auth";
import { getValidAccessToken, requestCdnLink } from "@/lib/torbox";
import { CdnQueueBusyError, enqueueCdnJob } from "@/lib/cdn-queue";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

export const dynamic = "force-dynamic";

const nextEpisodeSchema = z.object({
  file_id: z.number().int().positive(),
});

export async function POST(request: Request) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/next-episode", request);

  try {
    const { user, authMethod, errorResponse } = await requireDaemonOrActiveUser(request);
    if (errorResponse) return errorResponse;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ userId: user.id, authMethod, status: 400, reason: "invalid_json" }, "Rejected next-episode request");
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = nextEpisodeSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ userId: user.id, authMethod, status: 400, reason: "validation_failed" }, "Rejected next-episode payload");
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const currentFileId = parsed.data.file_id;
    const userLog = log.child({ userId: user.id, authMethod, currentFileId });

    const accessible = await getAccessibleFileForUser(currentFileId);
    if (!accessible) {
      userLog.warn({ status: 404, durationMs: elapsedMs(startedAt) }, "Next episode requested for unavailable file");
      return NextResponse.json(
        { error: "Media file not found or unavailable" },
        { status: 404 }
      );
    }

    const next = await findNextEpisodeForFile(user.id, currentFileId);
    if (!next) {
      userLog.debug({ status: 200, durationMs: elapsedMs(startedAt) }, "No next episode found");
      return NextResponse.json({ next: null });
    }

    let cdnUrl: string;
    try {
      cdnUrl = await enqueueCdnJob({
        userId: user.id,
        queueKey: next.torbox_account_id,
        signal: request.signal,
        run: async (jobSignal, releaseSlot) => {
          const accessToken = await getValidAccessToken(
            next.torbox_account_id,
            jobSignal
          );
          releaseSlot();
          return requestCdnLink(
            next.torbox_torrent_id,
            next.torbox_file_id,
            accessToken,
            jobSignal
          );
        },
      });
    } catch (e) {
      if (e instanceof CdnQueueBusyError) {
        userLog.warn(
          { nextFileId: next.file_id, status: 409, durationMs: elapsedMs(startedAt) },
          "Next episode CDN queue busy"
        );
        return NextResponse.json({ error: e.message }, { status: 409 });
      }
      userLog.warn(
        { err: e, nextFileId: next.file_id, status: 400, durationMs: elapsedMs(startedAt) },
        "Failed to mint next episode CDN link"
      );
      const message =
        e instanceof Error && e.message ? e.message : "Failed to generate CDN link";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    let startTime = "00:00";
    const watched = await getWatchedPosition(user.id, next.file_id);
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
      file_id: next.file_id,
      startTime,
      season_number: next.season_number,
      episode_number: next.episode_number,
    };
    if (next.episode_title) episode.episode_title = next.episode_title;

    userLog.info(
      {
        nextFileId: next.file_id,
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
