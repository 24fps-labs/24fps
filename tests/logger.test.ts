import { describe, expect, test } from "bun:test";
import fs from "fs";
import os from "os";
import path from "path";
import { PassThrough } from "stream";
import {
  DEFAULT_LOG_MAX_ENTRIES,
  createLogger,
  createRotatingFileDestination,
  createRouteLogger,
  resolveLogLevel,
  resolveMaxLogEntries,
  safeErrorSerializer,
  sanitizeRequestPath,
  scrubSensitiveString,
} from "../lib/logger";

function createMemoryDestination() {
  const chunks: string[] = [];
  const stream = new PassThrough();
  stream.on("data", (chunk: Buffer | string) => {
    chunks.push(typeof chunk === "string" ? chunk : chunk.toString("utf8"));
  });

  const parseLines = (): Array<Record<string, unknown>> =>
    chunks
      .join("")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);

  return { stream, parseLines };
}

describe("Pino structured logger and credential scrubbing", () => {
  test("emits valid NDJSON with service metadata and ISO timestamps", () => {
    const dest = createMemoryDestination();
    const log = createLogger({ level: "info", destination: dest.stream });

    log.info({ userId: 42, fileId: 99, durationMs: 18 }, "Minted CDN link");

    const lines = dest.parseLines();
    expect(lines).toHaveLength(1);
    const entry = lines[0];
    expect(entry.level).toBe(30);
    expect(entry.name).toBe("24fps-user");
    expect(typeof entry.time).toBe("string");
    expect(entry.userId).toBe(42);
    expect(entry.fileId).toBe(99);
    expect(entry.durationMs).toBe(18);
    expect(entry.msg).toBe("Minted CDN link");
  });

  test("redacts passwords, secrets, invite keys, TorBox tokens, and CDN URLs in objects", () => {
    const dest = createMemoryDestination();
    const log = createLogger({ level: "info", destination: dest.stream });

    log.info(
      {
        userId: 7,
        password: "super-secret-password",
        inviteKey: "INVITE-1234",
        playToken: "payload.abcdef",
        url: "https://store-01.torbox.app/d/abc/movie.mkv",
        torboxEmail: "ops@example.com",
        nested: {
          accessToken: "jwt-access-secret",
          refresh_token: "jwt-refresh-secret",
          cdn_url: "https://cdn.torbox.app/stream.mp4",
          deep: {
            secret: "deep-secret",
            safeFlag: true,
          },
        },
        headers: {
          cookie: "24fps-user-session=encrypted",
          authorization: "Bearer secret-bearer",
        },
      },
      "Sensitive payload check"
    );

    const rawOutput = JSON.stringify(dest.parseLines()[0]);
    expect(rawOutput).not.toContain("super-secret-password");
    expect(rawOutput).not.toContain("INVITE-1234");
    expect(rawOutput).not.toContain("payload.abcdef");
    expect(rawOutput).not.toContain("store-01.torbox.app");
    expect(rawOutput).not.toContain("ops@example.com");
    expect(rawOutput).not.toContain("jwt-access-secret");
    expect(rawOutput).not.toContain("jwt-refresh-secret");
    expect(rawOutput).not.toContain("cdn.torbox.app");
    expect(rawOutput).not.toContain("deep-secret");
    expect(rawOutput).not.toContain("24fps-user-session=encrypted");
    expect(rawOutput).not.toContain("secret-bearer");

    const entry = dest.parseLines()[0];
    expect(entry.userId).toBe(7);
    expect(entry.password).toBe("REDACTED");
    expect(entry.inviteKey).toBe("REDACTED");
    expect(entry.url).toBe("REDACTED");
    expect((entry.nested as Record<string, unknown>).accessToken).toBe("REDACTED");
    expect(
      ((entry.nested as Record<string, unknown>).deep as Record<string, unknown>).safeFlag
    ).toBe(true);
  });

  test("scrubs embedded credentials from error messages, causes, and strings", () => {
    const dest = createMemoryDestination();
    const log = createLogger({ level: "error", destination: dest.stream });

    const rootCause = Object.assign(
      new Error(
        "Request failed for https://api.themoviedb.org/3/search/movie?api_key=TMDB_SECRET_99&query=dune with postgresql://admin:dbpass@ep-db.neon.tech/24fps"
      ),
      {
        code: "23505",
        headers: { authorization: "Bearer should-be-stripped" },
        url: "https://store-02.torbox.app/d/secret/file.mkv",
      }
    );

    const outer = new Error(
      "TorBox request failed: https://api.torbox.app/v1/api/torrents/requestdl?torrent_id=10&file_id=1&token=TB_TOKEN_ABC and CDN https://edge-4.torbox.app/d/xyz/video.mp4",
      { cause: rootCause }
    );

    log.error({ err: outer, route: "/api/cdn-link" }, "CDN generation failed");

    const entry = dest.parseLines()[0];
    const serializedErr = entry.err as Record<string, unknown>;
    const raw = JSON.stringify(entry);

    expect(raw).not.toContain("TMDB_SECRET_99");
    expect(raw).not.toContain("dbpass");
    expect(raw).not.toContain("TB_TOKEN_ABC");
    expect(raw).not.toContain("edge-4.torbox.app");
    expect(raw).not.toContain("should-be-stripped");
    expect(raw).not.toContain("store-02.torbox.app");

    expect(serializedErr.message).toContain("https://api.torbox.app/v1/api/torrents/requestdl");
    expect(serializedErr.message).toContain("token=REDACTED");
    expect(serializedErr.message).toContain("REDACTED_URL");
    expect(serializedErr.headers).toBeUndefined();
    expect(serializedErr.url).toBeUndefined();

    const causeObj = serializedErr.cause as Record<string, unknown>;
    expect(causeObj.code).toBe("23505");
    expect(causeObj.message).toContain("api_key=REDACTED");
    expect(causeObj.message).toContain("postgresql://REDACTED");
  });

  test("scrubs JWTs, HMAC play tokens, daemon keys, AES ciphertexts, and query secrets", () => {
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
    const playToken = "eyJ1c2VySWQiOjEsImZpbGVJZCI6Mn0." + "a".repeat(64);
    const daemonKey = "42:" + "b".repeat(64);
    const aesCipher = "0123456789abcdef01234567:0123456789abcdef0123456789abcdef:deadbeef";

    const scrubbed = scrubSensitiveString(
      `jwt=${jwt} play=${playToken} daemon=${daemonKey} enc=${aesCipher} path=${sanitizeRequestPath("/api/x?token=abc&ok=1")}`
    );

    expect(scrubbed).not.toContain(jwt);
    expect(scrubbed).not.toContain(playToken);
    expect(scrubbed).not.toContain(daemonKey);
    expect(scrubbed).not.toContain(aesCipher);
    expect(scrubbed).not.toContain("token=abc");
    expect(scrubbed).toContain("token=REDACTED");
    expect(scrubbed).toContain("ok=1");
  });

  test("safeErrorSerializer handles plain strings and non-error objects", () => {
    expect(safeErrorSerializer("password=mysecret")).toEqual({
      message: "password=REDACTED",
    });
    expect(safeErrorSerializer({ token: "abc", detail: "ok" })).toEqual({
      token: "REDACTED",
      detail: "ok",
    });
  });

  test("createRouteLogger attaches route, method, and reqId", () => {
    const req = new Request("https://24fps.example.com/api/cdn-link", {
      method: "POST",
      headers: { "x-request-id": "req-abc-123" },
    });
    const child = createRouteLogger("/api/cdn-link", req);
    expect(child.bindings()).toEqual({
      name: "24fps-user",
      route: "/api/cdn-link",
      method: "POST",
      reqId: "req-abc-123",
    });

    const autoChild = createRouteLogger("/api/issues");
    expect(typeof autoChild.bindings().reqId).toBe("string");
    expect((autoChild.bindings().reqId as string).length).toBe(8);
  });

  test("resolveLogLevel validates overrides and defaults", () => {
    expect(resolveLogLevel("DEBUG")).toBe("debug");
    expect(resolveLogLevel("warn")).toBe("warn");
    expect(resolveLogLevel("invalid-level")).toBe("silent");
  });

  test("resolveMaxLogEntries validates overrides, env var, and defaults", () => {
    const previous = process.env.LOG_MAX_ENTRIES;
    try {
      delete process.env.LOG_MAX_ENTRIES;
      expect(resolveMaxLogEntries()).toBe(DEFAULT_LOG_MAX_ENTRIES);
      expect(resolveMaxLogEntries(25)).toBe(25);
      expect(resolveMaxLogEntries(" 40 ")).toBe(40);
      expect(resolveMaxLogEntries(0)).toBe(DEFAULT_LOG_MAX_ENTRIES);
      expect(resolveMaxLogEntries(-5)).toBe(DEFAULT_LOG_MAX_ENTRIES);
      expect(resolveMaxLogEntries("12.5")).toBe(DEFAULT_LOG_MAX_ENTRIES);
      expect(resolveMaxLogEntries("100abc")).toBe(DEFAULT_LOG_MAX_ENTRIES);
      expect(resolveMaxLogEntries("99999999999999999999999")).toBe(DEFAULT_LOG_MAX_ENTRIES);

      process.env.LOG_MAX_ENTRIES = "75";
      expect(resolveMaxLogEntries()).toBe(75);

      process.env.LOG_MAX_ENTRIES = "invalid";
      expect(resolveMaxLogEntries()).toBe(DEFAULT_LOG_MAX_ENTRIES);
    } finally {
      if (previous === undefined) {
        delete process.env.LOG_MAX_ENTRIES;
      } else {
        process.env.LOG_MAX_ENTRIES = previous;
      }
    }
  });

  test("writes logs to file instead of stdout and retains only the latest maxEntries", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "24fps-logger-test-"));
    const logFilePath = path.join(tempDir, "nested", "app.log");
    const originalStdoutWrite = process.stdout.write.bind(process.stdout);
    const stdoutChunks: string[] = [];

    process.stdout.write = ((chunk: string | Uint8Array) => {
      stdoutChunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
      return true;
    }) as typeof process.stdout.write;

    try {
      const log = createLogger({ level: "info", logFilePath, maxEntries: 3 });
      expect(fs.existsSync(logFilePath)).toBe(false);

      for (let i = 1; i <= 6; i += 1) {
        log.info({ seq: i }, `entry-${i}`);
      }

      expect(stdoutChunks).toHaveLength(0);
      const entries = fs
        .readFileSync(logFilePath, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>);

      expect(entries).toHaveLength(3);
      expect(entries.map((entry) => entry.seq)).toEqual([4, 5, 6]);
      expect(entries.map((entry) => entry.msg)).toEqual(["entry-4", "entry-5", "entry-6"]);

      const restartedLog = createLogger({ level: "info", logFilePath, maxEntries: 2 });
      restartedLog.info({ seq: 7 }, "entry-7");

      const restartedEntries = fs
        .readFileSync(logFilePath, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>);

      expect(restartedEntries).toHaveLength(2);
      expect(restartedEntries.map((entry) => entry.seq)).toEqual([6, 7]);
    } finally {
      process.stdout.write = originalStdoutWrite;
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test("rotating file destination handles single-entry limit, multiline chunks, and deleted directory", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "24fps-logger-edge-"));
    const logDir = path.join(tempDir, "logs");
    const logFilePath = path.join(logDir, "app.log");

    try {
      const single = createRotatingFileDestination(logFilePath, 1);
      single.write('{"n":1}\n');
      single.write('{"n":2}');
      expect(fs.readFileSync(logFilePath, "utf8")).toBe('{"n":2}\n');

      const multi = createRotatingFileDestination(logFilePath, 2);
      multi.write('{"n":3}\n{"n":4}\n{"n":5}\n');
      expect(fs.readFileSync(logFilePath, "utf8")).toBe('{"n":4}\n{"n":5}\n');

      fs.rmSync(logDir, { recursive: true, force: true });
      multi.write('{"n":6}\n');
      expect(fs.readFileSync(logFilePath, "utf8")).toBe('{"n":6}\n');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
