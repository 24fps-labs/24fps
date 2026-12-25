import { requireActiveUser } from "@/lib/api-auth";
import { registerClient } from "@/lib/remote-control";
import { createRouteLogger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(request?: Request) {
  const log = createRouteLogger("/api/remote-control", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const userId = user.id;
    let cleanup: (() => void) | undefined;
    let closed = false;

    const teardown = () => {
      if (closed) return;
      closed = true;
      request?.signal?.removeEventListener("abort", teardown);
      cleanup?.();
      log.debug({ userId }, "Remote control SSE disconnected");
    };

    const stream = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        log.debug({ userId }, "Remote control SSE connected");
        request?.signal?.addEventListener("abort", teardown, { once: true });
        cleanup = registerClient(userId, (data) => {
          if (closed) {
            throw new Error("Stream closed");
          }
          try {
            controller.enqueue(encoder.encode(`data:${JSON.stringify(data)}\n\n`));
          } catch (err) {
            teardown();
            throw err;
          }
        });
      },
      cancel() {
        teardown();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Remote control stream error");
    return new Response("Internal server error", { status: 500 });
  }
}
