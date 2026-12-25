import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { NextRequest } from "next/server";
import {
  sanitizeRedirectPath,
  usernameSchema,
  passwordSchema,
} from "../lib/auth-utils";
import { mintPlayToken, verifyPlayToken } from "../lib/crypto";
import { validateETag } from "../lib/library-etag";

const originalSecret = process.env.SESSION_SECRET;

beforeEach(() => {
  process.env.SESSION_SECRET = "test-session-secret-for-unit-tests-only-32bytes";
});

afterEach(() => {
  if (originalSecret !== undefined) process.env.SESSION_SECRET = originalSecret;
  else delete process.env.SESSION_SECRET;
});

describe("Auth redirects, play tokens & library ETag security", () => {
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

  test("play tokens mint and verify userId, sessionVersion, and fileId without TorBox fields", () => {
    const token = mintPlayToken({
      userId: 42,
      sessionVersion: 3,
      fileId: 99,
    });
    const payload = verifyPlayToken(token);
    expect(payload).toEqual({
      userId: 42,
      sessionVersion: 3,
      fileId: 99,
    });
    expect(verifyPlayToken(token + "tamper")).toBeNull();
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
