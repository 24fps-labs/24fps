import { NextResponse, type NextRequest } from "next/server";
import { unsealData } from "iron-session";
import { sanitizeRedirectPath } from "@/lib/auth-utils";
import type { SessionData } from "@/lib/types";

const SESSION_COOKIE_NAME = "24fps-user-session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export async function proxy(request: NextRequest) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    return NextResponse.next();
  }

  const sealed = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (sealed) {
    try {
      const session = await unsealData<SessionData>(sealed, {
        password: secret,
        ttl: SESSION_TTL_SECONDS,
      });
      if (session.userId && typeof session.sessionVersion === "number") {
        return NextResponse.next();
      }
    } catch {}
  }

  const loginUrl = new URL("/login", request.url);
  const target = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  const safeTarget = sanitizeRedirectPath(target);
  if (safeTarget !== "/") {
    loginUrl.searchParams.set("redirect", safeTarget);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/",
    "/requests/:path*",
    "/issues/:path*",
    "/settings/:path*",
    "/appearance/:path*",
  ],
};
