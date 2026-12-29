import { NextResponse } from "next/server";
import { z } from "zod";
import { requireDaemonOrActiveUser } from "@/lib/api-auth";
import {
  getAccessibleFileForUser,
  getWatchedPosition,
  upsertWatchedPosition,
} from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const progressSchema = z.object({
  file_id: z.number().int().positive(),
  position: z.number().nonnegative(),
  duration: z.number().nonnegative().nullable().optional(),
  completed: z.boolean(),
});

export async function GET(request: Request) {
  const log = createRouteLogger("/api/progress", request);

  try {
    const { user, errorResponse } = await requireDaemonOrActiveUser(request);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const fileId = parseInt(searchParams.get("file_id") || "", 10);

    if (Number.isNaN(fileId) || fileId <= 0) {
      log.warn({ userId: user.id, status: 400 }, "Invalid file_id query param");
      return NextResponse.json(
        { error: "Valid file_id query param is required" },
        { status: 400 }
      );
    }

    const [accessible, row] = await Promise.all([
      getAccessibleFileForUser(fileId),
      getWatchedPosition(user.id, fileId),
    ]);
    if (!accessible) {
      log.warn({ userId: user.id, fileId, status: 404 }, "Progress requested for unavailable file");
      return NextResponse.json(
        { error: "Media file not found or unavailable" },
        { status: 404 }
      );
    }

    log.debug({ userId: user.id, fileId, found: Boolean(row), status: 200 }, "Fetched watch progress");

    if (!row) {
      return NextResponse.json({ position: 0, duration: null, completed: false });
    }

    return NextResponse.json({
      position: row.position_seconds ?? 0,
      duration: row.duration_seconds ?? null,
      completed: !!row.completed,
    });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Progress fetch failed");
    return NextResponse.json({ error: "Failed to get progress" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const log = createRouteLogger("/api/progress", request);

  try {
    const { user, authMethod, errorResponse } = await requireDaemonOrActiveUser(request);
    if (errorResponse) return errorResponse;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ userId: user.id, authMethod, status: 400, reason: "invalid_json" }, "Rejected progress update");
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = progressSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ userId: user.id, authMethod, status: 400, reason: "validation_failed" }, "Rejected progress payload");
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { file_id: fileId, position, duration, completed } = parsed.data;

    const accessible = await getAccessibleFileForUser(fileId);
    if (!accessible) {
      log.warn(
        { userId: user.id, fileId, authMethod, status: 404 },
        "Progress reported for unavailable file"
      );
      return NextResponse.json(
        { error: "Media file not found or unavailable" },
        { status: 404 }
      );
    }

    const nearEnd =
      duration != null && duration > 0 && position >= duration - Math.min(60, duration * 0.1);
    const isCompleted = completed || nearEnd;

    await upsertWatchedPosition(
      user.id,
      fileId,
      position,
      duration ?? null,
      isCompleted
    );

    if (isCompleted) {
      log.info(
        { userId: user.id, fileId, authMethod, position, duration: duration ?? null },
        "Playback marked completed"
      );
    } else {
      log.debug(
        { userId: user.id, fileId, authMethod, position, duration: duration ?? null },
        "Saved watch progress tick"
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Progress save failed");
    return NextResponse.json({ error: "Failed to save progress" }, { status: 500 });
  }
}
