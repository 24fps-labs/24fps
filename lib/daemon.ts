import { toast } from "sonner";
import { safeParseJson, cleanErrorMessage } from "@/lib/utils";

export const DAEMON_URL = "http://localhost:9070";
const DAEMON_TIMEOUT_MS = 8000;

interface DaemonResponsePayload {
  status?: string;
  room?: string;
  progressSync?: boolean;
  warning?: string;
  error?: string;
}

export type DaemonRequestResult =
  | { ok: true; data: DaemonResponsePayload }
  | { ok: false; reachable: boolean; error: string };

async function postToDaemon(
  endpoint: "/play" | "/syncplay",
  body: Record<string, unknown>,
  unreachableMessage: string
): Promise<DaemonRequestResult> {
  let res: Response;
  try {
    res = await fetch(`${DAEMON_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(DAEMON_TIMEOUT_MS),
      body: JSON.stringify(body),
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "";
    const isConnError = !msg || /fetch|network|refused|abort|timeout/i.test(msg);
    return {
      ok: false,
      reachable: false,
      error: isConnError ? unreachableMessage : cleanErrorMessage(msg),
    };
  }

  const { ok, data, error } = await safeParseJson<DaemonResponsePayload>(
    res,
    "Daemon returned error status"
  );

  if (ok && data?.status === "launched") {
    return { ok: true, data };
  }

  return {
    ok: false,
    reachable: true,
    error: cleanErrorMessage(
      error || data?.error || "Aemond did not confirm that the player launched"
    ),
  };
}

export function playViaDaemon(body: Record<string, unknown>): Promise<DaemonRequestResult> {
  return postToDaemon(
    "/play",
    body,
    "Ensure Aemond is running on port 9070 on your machine."
  );
}

export function syncplayViaDaemon(body: Record<string, unknown>): Promise<DaemonRequestResult> {
  return postToDaemon(
    "/syncplay",
    body,
    "Ensure Aemond is running and syncplay.conf is configured."
  );
}

export function toastDaemonPlayResult(
  player: string,
  result: DaemonRequestResult,
  successDescription?: string
): void {
  const name = player.toUpperCase();
  if (result.ok) {
    if (result.data.warning) {
      toast.warning(`Launched ${name} — progress sync off`, {
        description: result.data.warning,
      });
    } else {
      toast.success(`Launched ${name} via Local Daemon`, {
        description: successDescription,
      });
    }
  } else if (!result.reachable) {
    toast.error("Local daemon connection failed", {
      description: result.error,
    });
  } else {
    toast.error(`Failed to launch ${name}`, {
      description: result.error,
    });
  }
}

export function toastDaemonSyncplayResult(
  player: string,
  result: DaemonRequestResult
): void {
  const name = player.toUpperCase();
  if (result.ok) {
    toast.success(`Syncplay launched via ${name}`, {
      description: `Joined room: ${result.data.room || "unknown"}`,
    });
  } else if (!result.reachable) {
    toast.error("Syncplay launch failed", {
      description: result.error,
    });
  } else {
    toast.error(`Failed to launch Syncplay (${name})`, {
      description: result.error,
    });
  }
}
