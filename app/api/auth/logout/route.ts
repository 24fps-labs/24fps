import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { createRouteLogger } from "@/lib/logger";

export async function POST(request?: Request) {
  const log = createRouteLogger("/api/auth/logout", request);

  try {
    const session = await getSession();
    const userId = session.userId;
    session.destroy();

    log.info({ userId: userId ?? null, status: 200 }, "User signed out");

    return NextResponse.json({ success: true });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Logout failed");
    return NextResponse.json(
      { success: false, error: "Logout failed" },
      { status: 500 }
    );
  }
}
