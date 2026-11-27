import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveUser } from "@/lib/api-auth";
import { getAccessibleFileForUser, upsertWatchedPosition } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const completeSchema = z.object({
  file_id: z.number().int().positive(),
});

export async function POST(request: Request) {
  const log = createRouteLogger("/api/library/continue-watching/complete", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ userId: user.id, status: 400, reason: "invalid_json" }, "Rejected mark-watched request");
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = completeSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ userId: user.id, status: 400, reason: "validation_failed" }, "Rejected mark-watched payload");
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const file = await getAccessibleFileForUser(parsed.data.file_id);
    if (!file) {
      log.warn(
        { userId: user.id, fileId: parsed.data.file_id, status: 404 },
        "Mark-watched target file unavailable"
      );
      return NextResponse.json(
        { error: "Media file not found or unavailable" },
        { status: 404 }
      );
    }

    await upsertWatchedPosition(user.id, file.fileId, 0, null, true);
    log.info({ userId: user.id, fileId: file.fileId, status: 200 }, "Marked file as watched");

    return NextResponse.json({ ok: true });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Mark-watched failed");
    return NextResponse.json({ error: "Failed to mark as watched" }, { status: 500 });
  }
}
