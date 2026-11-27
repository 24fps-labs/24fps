import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveUser } from "@/lib/api-auth";
import { getAccessibleFileForUser } from "@/lib/db";
import { getValidAccessToken, requestCdnLink } from "@/lib/torbox";
import { mintPlayToken } from "@/lib/crypto";
import { CdnQueueBusyError, enqueueCdnJob, getQueueDepth } from "@/lib/cdn-queue";
import { createRouteLogger, elapsedMs } from "@/lib/logger";
import type { CdnLinkSseEvent } from "@/lib/types";

export const dynamic = "force-dynamic";

const cdnLinkSchema = z.object({
  file_id: z.number().int().positive(),
});

function extractClientIp(request: Request): string | undefined {
  const xff = request.headers.get("x-forwarded-for");
  const candidate = xff?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim();
  if (!candidate) return undefined;
  // Ignore loopback / local development addresses so TorBox routes by server region cleanly
  if (candidate === "127.0.0.1" || candidate === "::1" || candidate.startsWith("::ffff:127.")) {
    return undefined;
  }
  return candidate;
}

function mapTorBoxError(e: unknown): { message: string; status: number } {
  if (e instanceof CdnQueueBusyError) {
    return { message: e.message, status: 409 };
  }
  const rawMessage = e instanceof Error ? e.message : "Failed to generate CDN link";
  const explicitStatus =
    typeof e === "object" && e !== null && "status" in e
      ? Number((e as { status?: unknown }).status)
      : NaN;

  if (/not found|removed/i.test(rawMessage)) {
    return { message: rawMessage, status: 404 };
  }
  if (!Number.isNaN(explicitStatus) && explicitStatus >= 400 && explicitStatus < 600) {
    return { message: rawMessage, status: explicitStatus };
  }
  return { message: rawMessage, status: 400 };
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  const baseLog = createRouteLogger("/api/cdn-link", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const log = baseLog.child({ userId: user.id });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ status: 400, reason: "invalid_json" }, "Rejected CDN link request");
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = cdnLinkSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ status: 400, reason: "validation_failed" }, "Rejected CDN link payload");
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const { file_id } = parsed.data;
    const accessibleFile = await getAccessibleFileForUser(file_id);
    if (!accessibleFile) {
      log.warn({ fileId: file_id, status: 404 }, "Requested unavailable media file");
      return NextResponse.json(
        { error: "Media file not found or unavailable" },
        { status: 404 }
      );
    }

    const userIp = extractClientIp(request);
    const wantsSse = request.headers.get("accept")?.includes("text/event-stream") ?? false;
    const mode = wantsSse ? "sse" : "json";
    const reqLog = log.child({
      fileId: accessibleFile.fileId,
      mediaId: accessibleFile.mediaId,
      mediaType: accessibleFile.mediaType,
      torboxAccountId: accessibleFile.torboxAccountId,
      mode,
    });

    const queueDepth = getQueueDepth(accessibleFile.torboxAccountId);
    reqLog.info(
      {
        queueActive: queueDepth.active,
        queuePending: queueDepth.pendingCount,
        hasUserIp: Boolean(userIp),
      },
      "Queued CDN link request"
    );

    const executeCdnGeneration = async (jobSignal: AbortSignal) => {
      const accessToken = await getValidAccessToken(
        accessibleFile.torboxAccountId,
        jobSignal
      );
      const cdnUrl = await requestCdnLink(
        accessibleFile.torboxTorrentId,
        accessibleFile.torboxFileId,
        accessToken,
        jobSignal,
        userIp
      );
      const playToken = mintPlayToken({
        userId: user.id,
        sessionVersion: user.sessionVersion,
        fileId: accessibleFile.fileId,
      });
      return { url: cdnUrl, playToken };
    };

    if (wantsSse) {
      const encoder = new TextEncoder();
      const abortController = new AbortController();

      const forwardAbort = () => abortController.abort();
      request.signal.addEventListener("abort", forwardAbort, { once: true });

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          let closed = false;
          const send = (event: CdnLinkSseEvent) => {
            if (closed) return;
            try {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            } catch {
              closed = true;
            }
          };

          const closeStream = () => {
            request.signal.removeEventListener("abort", forwardAbort);
            if (closed) return;
            closed = true;
            try {
              controller.close();
            } catch {
              // already closed
            }
          };

          enqueueCdnJob({
            userId: user.id,
            queueKey: accessibleFile.torboxAccountId,
            signal: abortController.signal,
            onProgress: (ev) => {
              if (ev.type === "queued" && ev.ahead > 0) {
                reqLog.debug({ ahead: ev.ahead }, "CDN request waiting in queue");
              }
              send(ev);
            },
            run: executeCdnGeneration,
          })
            .then((result) => {
              reqLog.info(
                { status: 200, durationMs: elapsedMs(startedAt) },
                "Minted CDN link"
              );
              send({ type: "ready", url: result.url, playToken: result.playToken });
              closeStream();
            })
            .catch((err) => {
              if (err instanceof DOMException && err.name === "AbortError") {
                reqLog.info(
                  { status: 499, durationMs: elapsedMs(startedAt), reason: "client_aborted" },
                  "CDN link stream aborted"
                );
                closeStream();
                return;
              }
              const { message, status } = mapTorBoxError(err);
              const logFn = status >= 500 ? reqLog.error.bind(reqLog) : reqLog.warn.bind(reqLog);
              logFn(
                { err, status, durationMs: elapsedMs(startedAt) },
                "CDN link SSE generation failed"
              );
              send({ type: "error", error: message, status });
              closeStream();
            });
        },
        cancel() {
          abortController.abort();
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    try {
      const result = await enqueueCdnJob({
        userId: user.id,
        queueKey: accessibleFile.torboxAccountId,
        signal: request.signal,
        run: executeCdnGeneration,
      });

      reqLog.info(
        { status: 200, durationMs: elapsedMs(startedAt) },
        "Minted CDN link"
      );

      return NextResponse.json({
        success: true,
        url: result.url,
        playToken: result.playToken,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        reqLog.info(
          { status: 499, durationMs: elapsedMs(startedAt), reason: "client_aborted" },
          "CDN link request aborted"
        );
        return NextResponse.json({ error: "Request cancelled" }, { status: 499 });
      }
      const { message, status } = mapTorBoxError(err);
      const logFn = status >= 500 ? reqLog.error.bind(reqLog) : reqLog.warn.bind(reqLog);
      logFn(
        { err, status, durationMs: elapsedMs(startedAt) },
        "CDN link generation failed"
      );
      return NextResponse.json({ error: message }, { status });
    }
  } catch (error) {
    baseLog.error(
      { err: error, status: 500, durationMs: elapsedMs(startedAt) },
      "Unhandled CDN link error"
    );
    return NextResponse.json(
      { error: "Failed to generate CDN link" },
      { status: 500 }
    );
  }
}
