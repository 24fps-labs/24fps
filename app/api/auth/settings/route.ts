import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { requireActiveUser } from "@/lib/api-auth";
import { updateUserPreferredPlayer } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";

const updateSchema = z.object({
  playerProtocol: z.string().min(1),
});

export async function GET(request?: Request) {
  const log = createRouteLogger("/api/auth/settings", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const session = await getSession();
    const playerProtocol = user.preferredPlayer || session.playerProtocol || "vlc";
    log.debug({ userId: user.id, playerProtocol, status: 200 }, "Fetched user settings");

    return NextResponse.json({ playerProtocol });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Settings fetch failed");
    return NextResponse.json({ error: "Failed to fetch settings" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const log = createRouteLogger("/api/auth/settings", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ userId: user.id, status: 400, reason: "invalid_json" }, "Rejected settings payload");
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      log.warn({ userId: user.id, status: 400, reason: "validation_failed" }, "Rejected settings update");
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    await updateUserPreferredPlayer(user.id, parsed.data.playerProtocol);

    const session = await getSession();
    session.playerProtocol = parsed.data.playerProtocol;
    await session.save();

    log.info(
      { userId: user.id, playerProtocol: parsed.data.playerProtocol, status: 200 },
      "Updated user settings"
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Settings update failed");
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
