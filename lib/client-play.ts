import { toast } from "sonner";
import { buildPlayerURL } from "@/lib/players";
import { LOCAL_DAEMON_PLAYERS } from "@/lib/constants";
import { requestQueuedCdnLink } from "@/lib/cdn-client";
import {
  playViaDaemon,
  syncplayViaDaemon,
  toastDaemonPlayResult,
  toastDaemonSyncplayResult,
} from "@/lib/daemon";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";

async function fetchResumeStartTime(fileId: number): Promise<string> {
  try {
    const query = new URLSearchParams({ file_id: String(fileId) });
    const res = await fetch(`/api/progress?${query.toString()}`);
    if (!res.ok) return "00:00";
    const { data: progress } = await safeParseJson(res);
    if (!progress) return "00:00";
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
      return String(Math.floor(position));
    }
  } catch {}
  return "00:00";
}

function readCustomPlayerTemplate(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return localStorage.getItem("24fps-custom-template")?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export async function launchPlayback(params: {
  fileId: number;
  playerProtocol: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { fileId, playerProtocol } = params;

  const [{ url: cdnUrl, daemonKeyId, error }, startTime] = await Promise.all([
    requestQueuedCdnLink(fileId),
    fetchResumeStartTime(fileId),
  ]);

  if (!cdnUrl) {
    const message = error || "Failed to get CDN link";
    toast.error("Playback failed", { description: cleanErrorMessage(message) });
    return { ok: false, error: message };
  }

  if (LOCAL_DAEMON_PLAYERS.includes(playerProtocol)) {
    const result = await playViaDaemon({
      player: playerProtocol,
      url: cdnUrl,
      startTime,
      file_id: fileId,
      daemon_key_id: daemonKeyId ?? undefined,
      reportUrl: `${window.location.origin}/api/progress`,
    });
    toastDaemonPlayResult(playerProtocol, result, "Stream active");
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  }

  const playerUrl = buildPlayerURL(playerProtocol, cdnUrl, readCustomPlayerTemplate());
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

export async function copyMediaLink(
  fileId: number,
  successMessage = "Link copied to clipboard"
): Promise<void> {
  const { url: cdnUrl, error } = await requestQueuedCdnLink(fileId);
  if (!cdnUrl) {
    toast.error("Failed to copy link", {
      description: error || "Unable to generate CDN link",
    });
    return;
  }
  try {
    await navigator.clipboard.writeText(cdnUrl);
    toast.success(successMessage);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Clipboard write failed";
    toast.error("Failed to copy link", { description: cleanErrorMessage(msg) });
  }
}

export async function downloadMediaFile(fileId: number): Promise<void> {
  const { url: cdnUrl, error } = await requestQueuedCdnLink(fileId);
  if (!cdnUrl) {
    toast.error("Download failed", {
      description: error || "Unable to generate CDN link",
    });
    return;
  }

  const openDownload = () => {
    window.open(cdnUrl, "_blank", "noopener,noreferrer");
  };

  if (navigator.userActivation && !navigator.userActivation.isActive) {
    toast.info("Your download is ready", {
      duration: 60_000,
      action: { label: "Download", onClick: openDownload },
    });
    return;
  }

  openDownload();
  toast.success("Download started");
}

export async function launchSyncplay(
  fileId: number,
  playerProtocol: string
): Promise<void> {
  if (!LOCAL_DAEMON_PLAYERS.includes(playerProtocol)) return;
  const { url: cdnUrl, error } = await requestQueuedCdnLink(fileId);
  if (!cdnUrl) {
    toast.error("Syncplay launch failed", {
      description: error || "Unable to generate CDN link",
    });
    return;
  }

  const result = await syncplayViaDaemon({
    player: playerProtocol,
    url: cdnUrl,
  });
  toastDaemonSyncplayResult(playerProtocol, result);
}
