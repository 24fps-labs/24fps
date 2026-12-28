import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { logger } = await import("@/lib/logger");
    logger.info(
      {
        event: "server_boot",
        nodeEnv: process.env.NODE_ENV ?? "development",
        logLevel: logger.level,
        runtime: typeof Bun !== "undefined" ? `bun/${Bun.version}` : `node/${process.version}`,
      },
      "24fps server initialized"
    );
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { logger, sanitizeRequestPath } = await import("@/lib/logger");
    const digest =
      typeof err === "object" && err !== null && "digest" in err
        ? String((err as { digest?: unknown }).digest)
        : undefined;

    logger.error(
      {
        err,
        digest,
        method: request.method,
        path: sanitizeRequestPath(request.path),
        routerKind: context.routerKind,
        routePath: context.routePath,
        routeType: context.routeType,
      },
      "Unhandled Next.js server request error"
    );
  }
};
