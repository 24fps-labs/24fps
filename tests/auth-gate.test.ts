import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { NextRequest } from "next/server";
import {
  sanitizeRedirectPath,
  usernameSchema,
  passwordSchema,
} from "../lib/auth-utils";
import {
  deriveDaemonKeyFingerprint,
  formatDaemonKey,
  parseDaemonKey,
  verifyDaemonKey,
} from "../lib/crypto";
import { validateETag } from "../lib/library-etag";

const originalSecret = process.env.SESSION_SECRET;

beforeEach(() => {
  process.env.SESSION_SECRET = "test-session-secret-for-unit-tests-only-32bytes";
});

afterEach(() => {
  if (originalSecret !== undefined) process.env.SESSION_SECRET = originalSecret;
  else delete process.env.SESSION_SECRET;
});

describe("Auth redirects, daemon keys & library ETag security", () => {
  test("sanitizeRedirectPath allows valid relative paths and blocks open redirects", () => {
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath("")).toBe("/");
    expect(sanitizeRedirectPath("/")).toBe("/");
    expect(sanitizeRedirectPath("/settings")).toBe("/settings");
    expect(sanitizeRedirectPath("/?tab=tv")).toBe("/?tab=tv");

    expect(sanitizeRedirectPath("https://evil.com")).toBe("/");
    expect(sanitizeRedirectPath("//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeRedirectPath("/api/auth/login")).toBe("/");
  });

  test("daemon keys derive, parse, verify, and rotate with userId and sessionVersion", () => {
    const key = formatDaemonKey(42, 3);
    const parsed = parseDaemonKey(key);
    expect(parsed?.userId).toBe(42);
    expect(parsed?.signatureHex).toMatch(/^[0-9a-f]{64}$/);

    expect(verifyDaemonKey(key, 42, 3)).toBe(true);
    expect(verifyDaemonKey(key, 42, 4)).toBe(false);
    expect(verifyDaemonKey(key, 43, 3)).toBe(false);
    expect(verifyDaemonKey(`${key}0`, 42, 3)).toBe(false);
    expect(verifyDaemonKey(key.slice(0, -1) + (key.endsWith("0") ? "1" : "0"), 42, 3)).toBe(false);

    expect(parseDaemonKey("")).toBeNull();
    expect(parseDaemonKey("0:" + "a".repeat(64))).toBeNull();
    expect(parseDaemonKey("1:deadbeef")).toBeNull();
    expect(parseDaemonKey("1:" + "g".repeat(64))).toBeNull();
    expect(parseDaemonKey("1:" + "a".repeat(64) + ":extra")).toBeNull();
    expect(parseDaemonKey("oauth:1:9999999999:" + "a".repeat(64))).toBeNull();
    expect(parseDaemonKey("1.5:" + "a".repeat(64))).toBeNull();

    const fp = deriveDaemonKeyFingerprint(key);
    expect(fp).toMatch(/^[0-9a-f]{32}$/);
    expect(fp).not.toContain(key);
    expect(deriveDaemonKeyFingerprint(formatDaemonKey(42, 4))).not.toBe(fp);
    expect(deriveDaemonKeyFingerprint(formatDaemonKey(43, 3))).not.toBe(fp);
  });

  test("validateETag returns 304 for matching single or multi-value If-None-Match", () => {
    const etag = 'W/"lib-1-abc123"';

    const hitSingle = new NextRequest("https://24fps.example.com/api/library/movies", {
      headers: { "if-none-match": etag },
    });
    const resSingle = validateETag(hitSingle, etag);
    expect(resSingle?.status).toBe(304);
    expect(resSingle?.headers.get("etag")).toBe(etag);

    const hitList = new NextRequest("https://24fps.example.com/api/library/movies", {
      headers: { "if-none-match": `W/"old", ${etag}` },
    });
    expect(validateETag(hitList, etag)?.status).toBe(304);

    const miss = new NextRequest("https://24fps.example.com/api/library/movies", {
      headers: { "if-none-match": 'W/"lib-1-different"' },
    });
    expect(validateETag(miss, etag)).toBeNull();
  });

  test("usernameSchema and passwordSchema enforce account rules", () => {
    expect(usernameSchema.safeParse("  alice_01.ok-2  ").success).toBe(true);
    expect(usernameSchema.parse("  alice_01  ")).toBe("alice_01");
    expect(usernameSchema.safeParse("ab").success).toBe(false);
    expect(usernameSchema.safeParse("a".repeat(33)).success).toBe(false);
    expect(usernameSchema.safeParse("bad name!").success).toBe(false);

    expect(passwordSchema.safeParse("1234567").success).toBe(false);
    expect(passwordSchema.safeParse("12345678").success).toBe(true);
    expect(passwordSchema.safeParse("a".repeat(101)).success).toBe(false);
  });
});
