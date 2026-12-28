import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

export interface SafeJsonResponse<T = Record<string, any>> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

export function cleanErrorMessage(msg: unknown): string {
  if (!msg) return "An unexpected error occurred";
  let str =
    typeof msg === "string"
      ? msg
      : (msg as { message?: string })?.message || String(msg);

  str = str.replace(/<[^>]*>/g, "").trim();

  str = str.replace(/^(Error:\s*)+/i, "");

  if (/database_error/i.test(str)) {
    return "Torrent not found or removed on TorBox";
  }
  if (/json parse|unexpected token|syntaxerror/i.test(str)) {
    return "Invalid response from server";
  }
  if (/failed to fetch|network error|econnrefused/i.test(str)) {
    return "Network connection failed";
  }

  if (str.length > 120) {
    str = str.slice(0, 117) + "...";
  }

  return str;
}

export async function safeParseJson<T = Record<string, any>>(
  res: Response,
  fallbackMessage = "Request failed"
): Promise<SafeJsonResponse<T>> {
  const status = res.status;
  const contentType = res.headers.get("content-type") || "";

  let rawText = "";
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status,
      data: null,
      error: `${fallbackMessage} (${status})`,
    };
  }

  const trimmed = rawText.trim();

  if (!trimmed) {
    return {
      ok: res.ok,
      status,
      data: null,
      error: res.ok ? null : `${fallbackMessage} (${status})`,
    };
  }

  if (contentType.includes("application/json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as T;
      if (!res.ok) {
        const parsedRecord = parsed as Record<string, unknown> | null;
        const details = parsedRecord?.details;
        const errorDetail =
          parsedRecord?.error ||
          parsedRecord?.detail ||
          parsedRecord?.message ||
          (Array.isArray(details) ? details.join("; ") : null) ||
          `${fallbackMessage} (${status})`;
        return { ok: false, status, data: parsed, error: cleanErrorMessage(String(errorDetail)) };
      }
      return { ok: true, status, data: parsed, error: null };
    } catch {}
  }

  if (!res.ok) {
    const isHtml = contentType.includes("text/html") || trimmed.includes("<html") || trimmed.includes("<!DOCTYPE");
    let errorMsg = `${fallbackMessage} (${status})`;

    if (isHtml) {
      const titleMatch = trimmed.match(/<title>([^<]+)<\/title>/i);
      if (titleMatch?.[1]?.trim()) {
        errorMsg = `${titleMatch[1].trim()} (${status})`;
      } else {
        errorMsg = `Server error (${status})`;
      }
    } else if (trimmed.length < 150) {
      errorMsg = trimmed;
    }

    return { ok: false, status, data: null, error: cleanErrorMessage(errorMsg) };
  }

  return { ok: true, status, data: null, error: null };
}

const TMDB_SIZE_SEGMENT_RE = /\/t\/p\/[^/]+\//;

export function tmdbSizedUrl(raw: string, size: string): string {
  if (!raw.includes("image.tmdb.org/t/p/")) return raw;
  return raw.replace(TMDB_SIZE_SEGMENT_RE, `/t/p/${size}/`);
}

export function tmdbPosterSrcSet(raw: string): string | undefined {
  if (!raw.includes("image.tmdb.org/t/p/")) return undefined;
  return `${tmdbSizedUrl(raw, "w342")} 342w, ${tmdbSizedUrl(raw, "w500")} 500w`;
}

export function tmdbBackdropSrcSet(raw: string): string | undefined {
  if (!raw.includes("image.tmdb.org/t/p/")) return undefined;
  return `${tmdbSizedUrl(raw, "w780")} 780w, ${tmdbSizedUrl(raw, "w1280")} 1280w`;
}

