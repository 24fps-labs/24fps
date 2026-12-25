/// <reference types="bun" />
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { requireActiveUser } from "@/lib/api-auth";
import { usernameSchema, passwordSchema } from "@/lib/auth-utils";
import {
  getUserPasswordHash,
  updateUserPassword,
  updateUserUsername,
} from "@/lib/db";
import { createRouteLogger, elapsedMs } from "@/lib/logger";

const accountUpdateSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("username"),
    username: usernameSchema,
  }),
  z.object({
    action: z.literal("password"),
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordSchema,
  }),
]);

export async function POST(request: Request) {
  const startedAt = performance.now();
  const log = createRouteLogger("/api/auth/account", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn(
        { userId: user.id, status: 400, reason: "invalid_json" },
        "Rejected account update payload"
      );
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = accountUpdateSchema.safeParse(body);
    if (!parsed.success) {
      log.warn(
        { userId: user.id, status: 400, reason: "validation_failed" },
        "Rejected account update"
      );
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    if (parsed.data.action === "username") {
      const nextUsername = parsed.data.username;
      if (nextUsername === user.username) {
        return NextResponse.json({ success: true, username: user.username });
      }

      const result = await updateUserUsername(user.id, nextUsername);
      if (!result.ok) {
        if (result.reason === "USERNAME_TAKEN") {
          log.warn(
            { userId: user.id, status: 409, reason: "username_taken" },
            "Rejected username change due to conflict"
          );
          return NextResponse.json(
            { error: "Username is already taken" },
            { status: 409 }
          );
        }
        return NextResponse.json({ error: "Account not found" }, { status: 404 });
      }

      log.info(
        {
          userId: user.id,
          oldUsername: user.username,
          newUsername: result.user.username,
          status: 200,
          durationMs: elapsedMs(startedAt),
        },
        "Updated username"
      );

      return NextResponse.json({ success: true, username: result.user.username });
    }

    const { currentPassword, newPassword } = parsed.data;
    const passwordHash = await getUserPasswordHash(user.id);
    if (!passwordHash) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const isValid = await Bun.password.verify(currentPassword, passwordHash);
    if (!isValid) {
      log.warn(
        { userId: user.id, status: 401, reason: "invalid_current_password" },
        "Rejected password change due to incorrect current password"
      );
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 401 }
      );
    }

    if (newPassword === currentPassword) {
      return NextResponse.json(
        { error: "New password must be different from your current password" },
        { status: 400 }
      );
    }

    const newHash = await Bun.password.hash(newPassword);
    const updated = await updateUserPassword(user.id, newHash);
    if (!updated) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    // Keep the current browser session valid while invalidating all other sessions.
    const session = await getSession();
    session.userId = updated.id;
    session.sessionVersion = updated.sessionVersion;
    session.playerProtocol = updated.preferredPlayer || session.playerProtocol || "vlc";
    await session.save();

    log.info(
      {
        userId: user.id,
        sessionVersion: updated.sessionVersion,
        status: 200,
        durationMs: elapsedMs(startedAt),
      },
      "Updated password"
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    log.error(
      { err: error, status: 500, durationMs: elapsedMs(startedAt) },
      "Account update failed"
    );
    return NextResponse.json(
      { error: "Failed to update account" },
      { status: 500 }
    );
  }
}
