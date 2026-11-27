/// <reference types="bun" />
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { redeemInviteKeyAndCreateUser } from "@/lib/db";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(32, "Username must be at most 32 characters")
    .regex(
      /^[a-zA-Z0-9_.-]+$/,
      "Username can only contain letters, numbers, underscores, dots, or hyphens"
    ),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(100, "Password must be at most 100 characters"),
  inviteKey: z.string().trim().min(1, "Invite key is required"),
});

export async function POST(request: Request) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/auth/register", request);

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ status: 400, reason: "invalid_json" }, "Rejected signup request");
      return NextResponse.json(
        { success: false, error: "Invalid JSON body" },
        { status: 400 }
      );
    }

    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ status: 400, reason: "validation_failed" }, "Rejected signup payload");
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { username, password, inviteKey } = parsed.data;
    const passwordHash = await Bun.password.hash(password);

    const result = await redeemInviteKeyAndCreateUser({
      code: inviteKey,
      username,
      passwordHash,
    });

    if (!result.ok) {
      if (result.reason === "INVALID_INVITE_KEY") {
        log.warn(
          { status: 403, username, reason: "invalid_invite_key" },
          "Invite key redemption rejected"
        );
        return NextResponse.json(
          { success: false, error: "Invalid, expired, or already used invite key" },
          { status: 403 }
        );
      }
      log.warn(
        { status: 409, username, reason: "username_taken" },
        "Signup rejected due to duplicate username"
      );
      return NextResponse.json(
        { success: false, error: "Username is already taken" },
        { status: 409 }
      );
    }

    const session = await getSession();
    session.userId = result.user.id;
    session.sessionVersion = result.user.sessionVersion;
    session.playerProtocol = result.user.preferredPlayer || "vlc";
    await session.save();

    log.info(
      {
        status: 200,
        userId: result.user.id,
        username: result.user.username,
        durationMs: elapsedMs(startedAt),
      },
      "User registered via invite key"
    );

    return NextResponse.json({
      success: true,
      status: result.user.status,
    });
  } catch (error) {
    log.error({ err: error, status: 500, durationMs: elapsedMs(startedAt) }, "Registration failed");
    return NextResponse.json(
      { success: false, error: "Registration failed. Please try again." },
      { status: 500 }
    );
  }
}
