import { NextResponse } from "next/server";
import { getSession } from "./session";
import { getUserById, type SafeUser } from "./db";
import { parseDaemonKey, verifyDaemonKey } from "./crypto";
import { getComponentLogger } from "./logger";

const authLog = getComponentLogger("api-auth");

/**
 * Resolves the authenticated user from the Iron-session cookie.
 * Checks both live DB existence/status and matching `sessionVersion`
 * so disabled or invalidated users are rejected immediately.
 */
export async function getAuthenticatedUserWithSession(): Promise<{
  session: Awaited<ReturnType<typeof getSession>>;
  user: SafeUser | null;
}> {
  const session = await getSession();
  if (!session.userId || typeof session.sessionVersion !== "number") {
    return { session, user: null };
  }

  const user = await getUserById(session.userId);
  if (!user) {
    authLog.warn({ userId: session.userId }, "Session references missing user");
    return { session, user: null };
  }
  if (user.sessionVersion !== session.sessionVersion) {
    authLog.info({ userId: user.id }, "Rejected stale session version");
    return { session, user: null };
  }

  return { session, user };
}

export async function getAuthenticatedUser(): Promise<SafeUser | null> {
  const { user } = await getAuthenticatedUserWithSession();
  return user;
}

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
 * Never falls back to cookies when an Authorization header is present and invalid.
 */
export async function requireDaemonOrActiveUser(request: Request): Promise<
  | { user: SafeUser; authMethod: "daemon_key" | "session"; errorResponse: null }
  | { user: null; authMethod: null; errorResponse: NextResponse }
> {
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      authLog.warn("Rejected malformed Authorization header");
      return {
        user: null,
        authMethod: null,
        errorResponse: NextResponse.json(
          { error: "Invalid daemon key" },
          { status: 401 }
        ),
      };
    }

    const token = match[1].trim();
    const parsed = parseDaemonKey(token);
    if (!parsed) {
      authLog.warn("Rejected malformed daemon key");
      return {
        user: null,
        authMethod: null,
        errorResponse: NextResponse.json(
          { error: "Invalid daemon key" },
          { status: 401 }
        ),
      };
    }

    const user = await getUserById(parsed.userId);
    if (!user || !verifyDaemonKey(token, user.id, user.sessionVersion)) {
      authLog.warn(
        { userId: parsed.userId, found: Boolean(user) },
        "Rejected invalid or rotated daemon key"
      );
      return {
        user: null,
        authMethod: null,
        errorResponse: NextResponse.json(
          { error: "Invalid or expired daemon key" },
          { status: 401 }
        ),
      };
    }

    if (user.status !== "active") {
      authLog.warn(
        { userId: user.id, status: user.status },
        "Blocked disabled user daemon request"
      );
      return {
        user: null,
        authMethod: null,
        errorResponse: NextResponse.json(
          { error: "Account access has been disabled", status: user.status },
          { status: 403 }
        ),
      };
    }

    return { user, authMethod: "daemon_key", errorResponse: null };
  }

  if (!request.headers.get("cookie")) {
    return {
      user: null,
      authMethod: null,
      errorResponse: NextResponse.json({ error: "Not authenticated" }, { status: 401 }),
    };
  }

  const { user, errorResponse } = await requireActiveUser();
  if (errorResponse) {
    return { user: null, authMethod: null, errorResponse };
  }

  return { user, authMethod: "session", errorResponse: null };
}
