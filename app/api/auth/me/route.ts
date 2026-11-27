import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/api-auth";
import { createRouteLogger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request?: Request) {
  const log = createRouteLogger("/api/auth/me", request);

  try {
    const user = await getAuthenticatedUser();
    if (!user || user.status !== "active") {
      if (user) {
        log.warn({ userId: user.id, accountStatus: user.status, status: 403 }, "Disabled account checked session");
      } else {
        log.debug({ status: 401 }, "Unauthenticated session check");
      }
      return NextResponse.json(
        { success: false, error: user ? "Account disabled" : "Not authenticated" },
        { status: user ? 403 : 401 }
      );
    }

    log.debug({ userId: user.id, status: 200 }, "Resolved active session");

    return NextResponse.json({
      success: true,
      username: user.username,
      user: {
        id: user.id,
        username: user.username,
        status: user.status,
        preferredPlayer: user.preferredPlayer,
      },
    });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Failed to resolve current user");
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
