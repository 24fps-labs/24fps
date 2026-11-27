/// <reference types="bun" />
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { getUserForLogin, updateUserLastLogin } from "@/lib/db";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/auth/login", request);

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ status: 400, reason: "invalid_json" }, "Rejected login request");
      return NextResponse.json(
        { success: false, error: "Invalid JSON body" },
        { status: 400 }
      );
    }

    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ status: 400, reason: "validation_failed" }, "Rejected login payload");
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { username, password } = parsed.data;
    const user = await getUserForLogin(username);
    if (!user) {
      log.warn({ status: 401, username, reason: "user_not_found" }, "Failed login attempt");
      return NextResponse.json(
        { success: false, error: "Invalid username or password" },
        { status: 401 }
      );
    }

    const isValid = await Bun.password.verify(password, user.passwordHash);
    if (!isValid) {
      log.warn(
        { status: 401, userId: user.id, username: user.username, reason: "invalid_password" },
        "Failed login attempt"
      );
      return NextResponse.json(
        { success: false, error: "Invalid username or password" },
        { status: 401 }
      );
    }

    if (user.status !== "active") {
      log.warn(
        { status: 403, userId: user.id, username: user.username, accountStatus: user.status },
        "Blocked disabled user login"
      );
      return NextResponse.json(
        { success: false, error: "This account has been disabled" },
        { status: 403 }
      );
    }

    await updateUserLastLogin(user.id);

    const session = await getSession();
    session.userId = user.id;
    session.sessionVersion = user.sessionVersion;
    session.playerProtocol = user.preferredPlayer || session.playerProtocol || "vlc";
    await session.save();

    log.info(
      {
        status: 200,
        userId: user.id,
        username: user.username,
        sessionVersion: user.sessionVersion,
        durationMs: elapsedMs(startedAt),
      },
      "User signed in"
    );

    return NextResponse.json({
      success: true,
      status: user.status,
    });
  } catch (error) {
    log.error({ err: error, status: 500, durationMs: elapsedMs(startedAt) }, "Login failed");
    return NextResponse.json(
      { success: false, error: "Login failed. Please try again." },
      { status: 500 }
    );
  }
}
