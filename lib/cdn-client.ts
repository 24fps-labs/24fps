import { toast } from "sonner";
import type { CdnLinkSseEvent } from "@/lib/types";
import { cleanErrorMessage, safeParseJson } from "@/lib/utils";

export interface QueuedCdnResult {
  url: string | null;
  daemonKeyId: string | null;
  error: string | null;
}

/**
 * Requests a fresh CDN URL from POST /api/cdn-link over SSE so
 * queued requests receive live `ahead` count updates in a single toast.
 */
export async function requestQueuedCdnLink(
  fileId: number,
  options?: { signal?: AbortSignal; showQueueToast?: boolean }
): Promise<QueuedCdnResult> {
  const showToast = options?.showQueueToast ?? true;
  let toastId: string | number | undefined;

  const dismissToast = () => {
    if (toastId !== undefined) {
      toast.dismiss(toastId);
      toastId = undefined;
    }
  };

  try {
    const res = await fetch("/api/cdn-link", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ file_id: fileId }),
      signal: options?.signal,
    });

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream")) {
      const { ok, data, error } = await safeParseJson<{
        url?: string;
        daemonKeyId?: string;
        error?: string;
      }>(res, "Failed to get CDN link");
      if (!ok || !data?.url) {
        const message =
          res.status === 409
            ? "A CDN request is already in progress"
            : error || "Failed to get CDN link";
        return { url: null, daemonKeyId: null, error: cleanErrorMessage(message) };
      }
      return { url: data.url, daemonKeyId: data.daemonKeyId ?? null, error: null };
    }

    if (!res.body) {
      return { url: null, daemonKeyId: null, error: "Empty response stream from server" };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const processFrame = (frame: string): QueuedCdnResult | null => {
      for (const line of frame.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const jsonText = line.slice(5).trim();
        if (!jsonText) continue;

        let event: CdnLinkSseEvent;
        try {
          event = JSON.parse(jsonText) as CdnLinkSseEvent;
        } catch {
          continue;
        }

        if (event.type === "queued") {
          if (showToast && event.ahead > 0) {
            const label =
              event.ahead === 1
                ? "Queued — 1 request ahead of you"
                : `Queued — ${event.ahead} requests ahead of you`;
            toastId = toast.loading(label, {
              id: toastId,
              description: "Waiting for your turn...",
            });
          }
        } else if (event.type === "processing") {
          if (showToast && toastId !== undefined) {
            toast.loading("Preparing your link...", {
              id: toastId,
              description: undefined,
            });
          }
        } else if (event.type === "ready") {
          dismissToast();
          return { url: event.url, daemonKeyId: event.daemonKeyId ?? null, error: null };
        } else if (event.type === "error") {
          dismissToast();
          return {
            url: null,
            daemonKeyId: null,
            error: cleanErrorMessage(event.error || "Failed to get CDN link"),
          };
        }
      }
      return null;
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          const finalResult = processFrame(buffer);
          if (finalResult) return finalResult;
        }
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";

      for (const frame of frames) {
        const result = processFrame(frame);
        if (result) return result;
      }
    }

    dismissToast();
    return { url: null, daemonKeyId: null, error: "Stream closed before link was ready" };
  } catch (err: unknown) {
    dismissToast();
    if (err instanceof DOMException && err.name === "AbortError") {
      return { url: null, daemonKeyId: null, error: "Request cancelled" };
    }
    const msg = err instanceof Error ? err.message : "Network connection error";
    return { url: null, daemonKeyId: null, error: cleanErrorMessage(msg) };
  }
}
