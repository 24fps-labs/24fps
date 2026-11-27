/**
 * Prevents open redirects by allowing only relative app paths (never protocol-relative `//` or `/api/auth/*`).
 */
export function sanitizeRedirectPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/";
  }
  if (trimmed.startsWith("/api/auth")) {
    return "/";
  }
  return trimmed;
}
