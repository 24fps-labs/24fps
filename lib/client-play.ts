import { toast } from "sonner";
import { buildPlayerURL } from "@/lib/players";
import { LOCAL_DAEMON_PLAYERS } from "@/lib/constants";
import { requestQueuedCdnLink } from "@/lib/cdn-client";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";

/**
 * Shared playback orchestration used across cards, episode views, and Continue Watching.
 * 1. POST /api/cdn-link (SSE queue) → { url, playToken }
 * 2. GET  /api/progress?file_id=... → resume state
 * 3. POST local daemon (/play) or invoke player protocol URI.
 */
export async function launchPlayback(params: {
  fileId: number;
  playerProtocol: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { fileId, playerProtocol } = params;

  const { url: cdnUrl, playToken, error } = await requestQueuedCdnLink(fileId);
  if (!cdnUrl || !playToken) {
    const message = error || "Failed to get CDN link";
    toast.error("Playback failed", { description: cleanErrorMessage(message) });
    return { ok: false, error: message };
  }

  let startTime = "00:00";
  try {
    const query = new URLSearchParams({ file_id: String(fileId) });
    const res = await fetch(`/api/progress?${query.toString()}`);
    if (res.ok) {
      const { data: progress } = await safeParseJson(res);
      if (progress) {
        const position = Number(progress.position ?? 0);
        const duration = progress.duration == null ? null : Number(progress.duration);
        const completed = Boolean(progress.completed);
        if (
          !completed &&
          position > 0 &&
          duration != null &&
          duration > 0 &&
          position < duration - 10
        ) {
          startTime = String(Math.floor(position));
        }
      }
    }
  } catch {
    // ignore — start from the beginning
  }

  if (LOCAL_DAEMON_PLAYERS.includes(playerProtocol)) {
    try {
      const daemonRes = await fetch("http://localhost:9070/play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player: playerProtocol,
          url: cdnUrl,
          startTime,
          file_id: fileId,
          token: playToken,
          reportUrl: `${window.location.origin}/api/progress`,
        }),
      });

      const { ok: daemonOk, error: daemonErr } = await safeParseJson(
        daemonRes,
        "Daemon returned error status"
      );

      if (daemonOk) {
        toast.success(`Launched ${playerProtocol.toUpperCase()} via Local Daemon`, {
          description: "Stream active",
        });
        return { ok: true };
      }
      throw new Error(daemonErr || "Daemon returned error status");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      const isConnError = !msg || /fetch|failed to fetch|network|refused/i.test(msg);
      toast.error("Local daemon connection failed", {
        description: isConnError
          ? "Ensure Relay Aemond is running on port 9070 on your machine."
          : cleanErrorMessage(msg),
      });
      return { ok: false, error: "Local daemon connection failed" };
    }
  }

  const playerUrl = buildPlayerURL(playerProtocol, cdnUrl);
  const link = document.createElement("a");
  link.href = playerUrl;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  toast.success(`Opening in ${playerProtocol.toUpperCase()}`, {
    description: "Stream active",
  });
  return { ok: true };
}
