export function extractClientIp(request: Request): string | undefined {
  const xff = request.headers.get("x-forwarded-for");
  const candidate = xff?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim();
  if (!candidate) return undefined;
  if (candidate === "127.0.0.1" || candidate === "::1" || candidate.startsWith("::ffff:127.")) {
    return undefined;
  }
  return candidate;
}
