import fs from "fs";
import path from "path";
import pino, {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from "pino";

export const DEFAULT_LOG_FILE_PATH = path.resolve(process.cwd(), "logs", "app.log");
export const DEFAULT_LOG_MAX_ENTRIES = 1000;

const VALID_LEVELS = new Set([
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
]);

const REDACT_PATHS = [
  "password",
  "passwordHash",
  "password_hash",
  "torboxPassword",
  "torbox_password",
  "newPassword",
  "currentPassword",
  "secret",
  "sessionSecret",
  "SESSION_SECRET",
  "apiKey",
  "api_key",
  "tbSbAnonKey",
  "TB_SB_ANON_KEY",
  "DATABASE_URL",
  "connectionString",
  "token",
  "playToken",
  "play_token",
  "daemonKey",
  "daemon_key",
  "accessToken",
  "access_token",
  "refreshToken",
  "refresh_token",
  "anonKey",
  "inviteKey",
  "invite_key",
  "inviteCode",
  "invite_code",
  "code",
  "authorization",
  "cookie",
  "set-cookie",
  "url",
  "cdnUrl",
  "cdn_url",
  "downloadUrl",
  "download_url",
  "torboxEmail",
  "torbox_email",
  "*.password",
  "*.passwordHash",
  "*.password_hash",
  "*.torboxPassword",
  "*.torbox_password",
  "*.secret",
  "*.sessionSecret",
  "*.apiKey",
  "*.api_key",
  "*.connectionString",
  "*.token",
  "*.playToken",
  "*.play_token",
  "*.daemonKey",
  "*.daemon_key",
  "*.accessToken",
  "*.access_token",
  "*.refreshToken",
  "*.refresh_token",
  "*.anonKey",
  "*.inviteKey",
  "*.invite_key",
  "*.inviteCode",
  "*.invite_code",
  "*.authorization",
  "*.cookie",
  "*.set-cookie",
  "*.url",
  "*.cdnUrl",
  "*.cdn_url",
  "*.downloadUrl",
  "*.download_url",
  "*.torboxEmail",
  "*.torbox_email",
  "*.*.password",
  "*.*.secret",
  "*.*.token",
  "*.*.accessToken",
  "*.*.refreshToken",
  "*.*.authorization",
  "*.*.cookie",
  "*.*.url",
  "*.*.cdnUrl",
];

const SENSITIVE_KEY_PATTERN =
  /^(password|passwordhash|password_hash|torboxpassword|torbox_password|newpassword|currentpassword|secret|sessionsecret|session_secret|apikey|api_key|tbsbanonkey|tb_sb_anon_key|database_url|connectionstring|token|playtoken|play_token|daemonkey|daemon_key|accesstoken|access_token|refreshtoken|refresh_token|anonkey|invitekey|invite_key|invitecode|invite_code|authorization|cookie|set-cookie|url|cdnurl|cdn_url|downloadurl|download_url|torboxemail|torbox_email)$/i;

const STRIPPED_ERROR_KEYS = new Set([
  "config",
  "request",
  "response",
  "headers",
  "url",
]);

export function resolveLogLevel(override?: string): string {
  const candidate = (override ?? process.env.LOG_LEVEL ?? "").trim().toLowerCase();
  if (candidate && VALID_LEVELS.has(candidate)) {
    return candidate;
  }
  if (process.env.NODE_ENV === "test") {
    return "silent";
  }
  return "info";
}

export function scrubSensitiveString(input: string): string {
  let out = input;

  out = out.replace(/\bpostgres(?:ql)?:\/\/[^\s"'`<>]+/gi, "postgresql://REDACTED");
  out = out.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi, "$1 REDACTED");
  out = out.replace(
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    "REDACTED_JWT"
  );
  out = out.replace(/\b[A-Za-z0-9_-]{16,}\.[0-9a-fA-F]{64}\b/g, "REDACTED_TOKEN");
  out = out.replace(/\b[1-9]\d*:[0-9a-fA-F]{64}\b/g, "REDACTED_DAEMON_KEY");
  out = out.replace(
    /\b[0-9a-fA-F]{24}:[0-9a-fA-F]{32}:[0-9a-fA-F]{2,}\b/g,
    "REDACTED_CIPHERTEXT"
  );

  // Replace TorBox CDN/storage URLs entirely while keeping non-CDN API hosts traceable after query scrubbing.
  out = out.replace(/https?:\/\/[^\s"'`<>]+/gi, (rawUrl) => {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      const isTorboxInfra =
        host === "torbox.app" ||
        host.endsWith(".torbox.app") ||
        host.includes("torboxcdn") ||
        host.includes("tbcdn");

      if (
        isTorboxInfra &&
        !parsed.pathname.startsWith("/v1/api/") &&
        !parsed.pathname.startsWith("/auth/v1/")
      ) {
        return "REDACTED_URL";
      }

      for (const key of Array.from(parsed.searchParams.keys())) {
        if (
          /^(api_key|apikey|token|access_token|refresh_token|password|secret|key|invite_key|code|sig)$/i.test(
            key
          )
        ) {
          parsed.searchParams.set(key, "REDACTED");
        }
      }
      return parsed.toString();
    } catch {
      return rawUrl;
    }
  });

  out = out.replace(
    /([?&](?:api_key|apikey|token|access_token|refresh_token|password|secret|key|invite_key|code|sig)=)([^&#\s"'`<>]+)/gi,
    "$1REDACTED"
  );

  out = out.replace(
    /\b(password|secret|access_token|refresh_token|play_token|daemon_key|daemonkey|api_key|apikey|invite_key|session_secret|torbox_password)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;}\]]+)/gi,
    "$1=REDACTED"
  );

  return out;
}

export function sanitizeRequestPath(rawPath: string): string {
  return scrubSensitiveString(rawPath);
}

function scrubNestedValue(
  value: unknown,
  seen: WeakSet<object>,
  depth: number
): unknown {
  if (typeof value === "string") {
    return scrubSensitiveString(value);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Error) {
    return safeErrorSerializer(value, depth + 1, seen);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (depth >= 6 || seen.has(value)) {
    return value;
  }

  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => scrubNestedValue(item, seen, depth + 1));
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = "REDACTED";
    } else {
      out[key] = scrubNestedValue(entry, seen, depth + 1);
    }
  }
  return out;
}

export function safeErrorSerializer(
  err: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): Record<string, unknown> | unknown {
  if (!(err instanceof Error)) {
    if (typeof err === "string") {
      return { message: scrubSensitiveString(err) };
    }
    if (err !== null && typeof err === "object") {
      return scrubNestedValue(err, seen, depth);
    }
    return { message: String(err) };
  }

  if (seen.has(err)) {
    return { type: err.name, message: "Circular error reference" };
  }
  seen.add(err);

  const serialized = pino.stdSerializers.err(err) as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {
    type: typeof serialized.type === "string" ? serialized.type : err.name,
    message: scrubSensitiveString(
      typeof serialized.message === "string" ? serialized.message : err.message
    ),
  };

  if (typeof serialized.stack === "string") {
    cleaned.stack = scrubSensitiveString(serialized.stack);
  }

  if (err.cause !== undefined && depth < 3) {
    cleaned.cause = safeErrorSerializer(err.cause, depth + 1, seen);
  }

  for (const [key, val] of Object.entries(serialized)) {
    if (key === "type" || key === "message" || key === "stack" || key === "raw") {
      continue;
    }
    if (STRIPPED_ERROR_KEYS.has(key.toLowerCase())) {
      continue;
    }
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      cleaned[key] = "REDACTED";
      continue;
    }
    if (key === "cause") {
      if (depth < 3) {
        cleaned.cause = safeErrorSerializer(val, depth + 1, seen);
      }
      continue;
    }
    cleaned[key] = scrubNestedValue(val, seen, depth + 1);
  }

  return cleaned;
}

export function resolveMaxLogEntries(override?: number | string): number {
  const raw =
    override !== undefined ? String(override) : (process.env.LOG_MAX_ENTRIES ?? "");
  const candidate = raw.trim();
  if (/^\d+$/.test(candidate)) {
    const parsed = Number.parseInt(candidate, 10);
    if (Number.isSafeInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_LOG_MAX_ENTRIES;
}

function countNonEmptyLines(value: string): number {
  return value.split(/\r?\n/).filter((line) => line.length > 0).length;
}

export function createRotatingFileDestination(
  filePath: string,
  maxEntries: number = resolveMaxLogEntries()
): DestinationStream {
  const limit = resolveMaxLogEntries(maxEntries);
  const dir = path.dirname(filePath);
  let lineCount: number | null = null;

  const ensureDir = () => {
    fs.mkdirSync(dir, { recursive: true });
  };

  const append = (payload: string) => {
    try {
      fs.appendFileSync(filePath, payload, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        ensureDir();
        fs.appendFileSync(filePath, payload, "utf8");
        return;
      }
      throw error;
    }
  };

  const trimToLimit = () => {
    const content = fs.readFileSync(filePath, "utf8");
    const lines = content.split(/\r?\n/).filter((line) => line.length > 0);
    if (lines.length <= limit) {
      lineCount = lines.length;
      return;
    }
    const kept = lines.slice(-limit);
    const tmpPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, `${kept.join("\n")}\n`, "utf8");
      fs.renameSync(tmpPath, filePath);
      lineCount = kept.length;
    } catch (error) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {}
      throw error;
    }
  };

  return {
    write(chunk: string) {
      if (!chunk) {
        return;
      }
      const payload = chunk.endsWith("\n") ? chunk : `${chunk}\n`;
      const incomingLines = countNonEmptyLines(payload);
      if (incomingLines === 0) {
        return;
      }

      if (lineCount === null) {
        ensureDir();
      }

      append(payload);

      if (lineCount === null || lineCount + incomingLines > limit) {
        trimToLimit();
      } else {
        lineCount += incomingLines;
      }
    },
  };
}

export interface CreateLoggerOptions {
  level?: string;
  name?: string;
  destination?: DestinationStream;
  logFilePath?: string;
  maxEntries?: number;
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const pinoOptions: LoggerOptions = {
    name: options.name ?? "24fps-user",
    level: resolveLogLevel(options.level),
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: REDACT_PATHS,
      censor: "REDACTED",
    },
    serializers: {
      err: (err) => safeErrorSerializer(err),
      error: (err) => safeErrorSerializer(err),
      msg: (msg) => (typeof msg === "string" ? scrubSensitiveString(msg) : msg),
    },
    formatters: {
      log(obj) {
        const seen = new WeakSet<object>();
        const formatted: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(obj)) {
          if (key === "err" || key === "error") {
            formatted[key] = value;
          } else if (SENSITIVE_KEY_PATTERN.test(key)) {
            formatted[key] = "REDACTED";
          } else {
            formatted[key] = scrubNestedValue(value, seen, 0);
          }
        }
        return formatted;
      },
    },
  };

  const destination =
    options.destination ??
    createRotatingFileDestination(
      options.logFilePath ?? DEFAULT_LOG_FILE_PATH,
      resolveMaxLogEntries(options.maxEntries)
    );

  return pino(pinoOptions, destination);
}

const globalForLogger = globalThis as unknown as {
  __24fpsUserLogger?: Logger;
};

export const logger: Logger = (globalForLogger.__24fpsUserLogger ??= createLogger());

export function getComponentLogger(
  component: string,
  bindings?: Record<string, unknown>
): Logger {
  return logger.child({ component, ...bindings });
}

export function createRouteLogger(route: string, request?: Request): Logger {
  const incomingReqId = request?.headers.get("x-request-id")?.trim();
  const reqId =
    incomingReqId && incomingReqId.length <= 64
      ? incomingReqId
      : crypto.randomUUID().slice(0, 8);

  return logger.child({
    route,
    ...(request ? { method: request.method } : {}),
    reqId,
  });
}

export function elapsedMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}
