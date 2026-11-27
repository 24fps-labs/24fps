import { NextResponse } from "next/server";
import { getSession } from "./session";
import { getUserById, type SafeUser } from "./db";
import { verifyPlayToken } from "./crypto";
import { getComponentLogger } from "./logger";

const authLog = getComponentLogger("api-auth");

/**
 * Resolves the authenticated user from the Iron-session cookie.
 * Checks both live DB existence/status and matching `sessionVersion`
 * so disabled or invalidated users are rejected immediately.
 */
export async function getAuthenticatedUser(): Promise<SafeUser | null> {
  const session = await getSession();
  if (!session.userId || typeof session.sessionVersion !== "number") return null;

  const user = await getUserById(session.userId);
  if (!user) {
    authLog.warn({ userId: session.userId }, "Session references missing user");
    return null;
  }
  if (user.sessionVersion !== session.sessionVersion) {
    authLog.info({ userId: user.id }, "Rejected stale session version");
    return null;
  }

  return user;
}

/**
 * Enforces both authentication and active user status (`status === "active"`).
 */
export async function requireActiveUser(): Promise<
  | { user: SafeUser; errorResponse: null }
  | { user: null; errorResponse: NextResponse }
> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: "Not authenticated" }, { status: 401 }),
    };
  }

  if (user.status !== "active") {
    authLog.warn({ userId: user.id, status: user.status }, "Blocked disabled user request");
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Account access has been disabled", status: user.status },
        { status: 403 }
      ),
    };
  }

  return { user, errorResponse: null };
}

/**
 * Verifies an HMAC play token from a local player daemon AND ensures the user
 * account is active and its sessionVersion matches.
 */
export async function requireActivePlayToken(token: string) {
  const payload = verifyPlayToken(token);
  if (!payload) {
    authLog.warn("Rejected invalid or expired play token");
    return {
      payload: null,
      user: null,
      errorResponse: NextResponse.json(
        { error: "Invalid or expired token" },
        { status: 401 }
      ),
    };
  }

  const user = await getUserById(payload.userId);
  if (
    !user ||
    user.status !== "active" ||
    user.sessionVersion !== payload.sessionVersion
  ) {
    authLog.warn(
      { userId: payload.userId, fileId: payload.fileId, found: Boolean(user), status: user?.status },
      "Play token rejected due to user status or session version"
    );
    return {
      payload: null,
      user: null,
      errorResponse: NextResponse.json(
        { error: "Account access denied" },
        { status: 403 }
      ),
    };
  }

  return { payload, user, errorResponse: null };
}
