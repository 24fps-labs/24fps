import {
  TORBOX_ENDPOINTS,
  getTbSbAnonKey,
  TOKEN_REFRESH_BUFFER_S,
} from "./torbox-config";
import { decrypt } from "./crypto";
import { getComponentLogger } from "./logger";
import {
  getAccountById,
  updateAccountError,
  updateAccountTokens,
} from "./db";

const torboxLog = getComponentLogger("torbox");

export interface TorBoxAuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  expires_at: number;
  refresh_token: string;
  user: {
    id: string;
    email: string;
    [key: string]: unknown;
  };
}

export interface TorBoxCdnResponse {
  success: boolean;
  error: string | null;
  detail: string;
  data: string;
}

type TorBoxError = Error & { status: number; code?: string };

const REJECTED_TOKEN_CODES = ["BAD_TOKEN", "AUTH_ERROR", "NO_AUTH"];

function createTorBoxError(message: string, status: number, code?: string): TorBoxError {
  const err = new Error(message) as TorBoxError;
  err.status = status;
  err.code = code;
  return err;
}

export function isRejectedTokenError(e: unknown): boolean {
  return e instanceof Error && REJECTED_TOKEN_CODES.includes((e as TorBoxError).code ?? "");
}

export async function authenticateTorBox(
  email: string,
  password: string,
  signal?: AbortSignal
): Promise<TorBoxAuthResponse> {
  const anonKey = getTbSbAnonKey();

  const res = await fetch(TORBOX_ENDPOINTS.AUTH_LOGIN, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
    signal,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message =
      (body as { error_description?: string }).error_description ||
      (body as { msg?: string }).msg ||
      `Authentication failed (${res.status})`;
    throw createTorBoxError(message, res.status);
  }

  return res.json();
}

export async function refreshTorBoxToken(
  refreshToken: string,
  signal?: AbortSignal
): Promise<TorBoxAuthResponse> {
  const anonKey = getTbSbAnonKey();

  const res = await fetch(TORBOX_ENDPOINTS.AUTH_REFRESH, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
    signal,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message =
      (body as { error_description?: string }).error_description ||
      `Token refresh failed (${res.status})`;
    throw createTorBoxError(message, res.status);
  }

  return res.json();
}

/**
 * Resolves a valid TorBox access token for the given account ID.
 * Expects serialization via cdn-queue per torboxAccountId to avoid concurrent
 * rotating refresh token races.
 */
export async function getValidAccessToken(
  torboxAccountId: number,
  signal?: AbortSignal
): Promise<string> {
  const account = await getAccountById(torboxAccountId);
  if (!account) {
    throw createTorBoxError("TorBox account not found", 404);
  }
  if (!account.is_active) {
    throw createTorBoxError("TorBox account is currently inactive", 503);
  }

  const now = Math.floor(Date.now() / 1000);

  if (
    account.access_token &&
    account.token_expires_at &&
    now + TOKEN_REFRESH_BUFFER_S < account.token_expires_at
  ) {
    return account.access_token;
  }

  if (account.refresh_token) {
    try {
      const refreshed = await refreshTorBoxToken(account.refresh_token, signal);
      await updateAccountTokens(
        torboxAccountId,
        refreshed.access_token,
        refreshed.refresh_token,
        refreshed.expires_at
      );
      torboxLog.info({ torboxAccountId }, "Refreshed TorBox access token");
      return refreshed.access_token;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      torboxLog.warn(
        { err: e, torboxAccountId },
        "TorBox token refresh failed; falling back to re-authentication"
      );
    }
  }

  let password: string;
  try {
    password = decrypt(account.torbox_password);
  } catch (e) {
    const errMsg = "Failed to decrypt stored TorBox credentials";
    torboxLog.error({ err: e, torboxAccountId }, errMsg);
    await updateAccountError(torboxAccountId, errMsg);
    throw createTorBoxError(errMsg, 500);
  }

  try {
    const authResult = await authenticateTorBox(account.torbox_email, password, signal);
    await updateAccountTokens(
      torboxAccountId,
      authResult.access_token,
      authResult.refresh_token,
      authResult.expires_at
    );
    torboxLog.info({ torboxAccountId }, "Re-authenticated TorBox account");
    return authResult.access_token;
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError")) {
      const msg = e instanceof Error ? e.message : "TorBox authentication failed";
      torboxLog.error({ err: e, torboxAccountId }, "TorBox re-authentication failed");
      await updateAccountError(torboxAccountId, msg);
    }
    throw e;
  }
}

export async function requestCdnLink(
  torboxTorrentId: number,
  torboxFileId: number,
  accessToken: string,
  signal?: AbortSignal,
  userIp?: string
): Promise<string> {
  const url = new URL(TORBOX_ENDPOINTS.TORRENTS_REQUEST_DL);
  url.searchParams.set("torrent_id", String(torboxTorrentId));
  url.searchParams.set("file_id", String(torboxFileId));
  url.searchParams.set("token", accessToken);
  if (userIp?.trim()) {
    url.searchParams.set("user_ip", userIp.trim());
  }

  const res = await fetch(url.toString(), {
    cache: "no-store",
    signal,
  });

  if (!res.ok) {
    let errorMsg =
      res.status === 429
        ? "TorBox rate limit reached. Please wait a moment."
        : `Failed to request CDN link (${res.status})`;
    let errorCode: string | undefined;
    try {
      const errJson = await res.json();
      if (errJson?.error) errorCode = String(errJson.error);
      if (errJson?.error === "DATABASE_ERROR") {
        errorMsg = "Torrent not found or removed on TorBox";
      } else if (errJson?.detail) {
        errorMsg = String(errJson.detail);
      } else if (errJson?.error) {
        errorMsg = String(errJson.error);
      }
    } catch {}
    throw createTorBoxError(errorMsg, res.status, errorCode);
  }

  let body: TorBoxCdnResponse;
  try {
    body = await res.json();
  } catch {
    throw createTorBoxError(`TorBox returned invalid response (${res.status})`, 502);
  }

  if (!body.success || !body.data) {
    throw createTorBoxError(
      body.error || body.detail || "TorBox API returned no CDN URL",
      400,
      body.error ?? undefined
    );
  }

  return body.data;
}
