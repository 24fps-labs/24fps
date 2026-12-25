import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import type { SessionData } from "./types";

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export const sessionOptions: SessionOptions = {
  password: process.env.SESSION_SECRET as string,
  cookieName: "24fps-user-session",
  ttl: SESSION_TTL_SECONDS,
  cookieOptions: {
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    sameSite: "lax" as const,
    maxAge: SESSION_TTL_SECONDS - 60,
  },
};

export async function getSession() {
  const cookieStore = await cookies();
  return getIronSession<SessionData>(cookieStore, sessionOptions);
}

export async function hasValidSessionCookie(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    if (!cookieStore.get(sessionOptions.cookieName)?.value) return false;
    const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
    return Boolean(session.userId && typeof session.sessionVersion === "number");
  } catch {
    return false;
  }
}

export async function getSessionForResponse(request: Request, response: Response) {
  return getIronSession<SessionData>(request, response, sessionOptions);
}
