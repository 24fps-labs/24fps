import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const USER_ID_PATTERN = /^[1-9]\d*$/;
const HEX_SIG_PATTERN = /^[0-9a-f]{64}$/i;

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET environment variable is not set");
  }
  return secret;
}

function deriveKey(): Buffer {
  return createHash("sha256").update(getSessionSecret()).digest();
}

export function encrypt(plaintext: string): string {
  const key = deriveKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [iv.toString("hex"), authTag.toString("hex"), encrypted.toString("hex")].join(":");
}

export function decrypt(ciphertext: string): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid ciphertext format");
  }

  const [ivHex, tagHex, ctHex] = parts;
  const key = deriveKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(tagHex, "hex");
  const ct = Buffer.from(ctHex, "hex");

  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

// Per-user HMAC daemon keys (Aemond → server Bearer auth)
// Format: "<userId>:<hex(hmac-sha256)>" derived from userId and sessionVersion.

export function deriveDaemonKey(userId: number, sessionVersion: number): string {
  return createHmac("sha256", getSessionSecret())
    .update(`daemon:${userId}:${sessionVersion}`)
    .digest("hex");
}

export function formatDaemonKey(userId: number, sessionVersion: number): string {
  return `${userId}:${deriveDaemonKey(userId, sessionVersion)}`;
}

/** Non-reversible fingerprint so Aemond can verify a key match without receiving the key. */
export function deriveDaemonKeyFingerprint(daemonKey: string): string {
  return createHash("sha256").update(`daemon-fp:${daemonKey}`).digest("hex").slice(0, 32);
}

export function parseDaemonKey(
  token: string
): { userId: number; signatureHex: string } | null {
  const sep = token.indexOf(":");
  if (sep === -1 || token.indexOf(":", sep + 1) !== -1) return null;

  const userIdStr = token.slice(0, sep);
  const signatureHex = token.slice(sep + 1);
  if (!USER_ID_PATTERN.test(userIdStr) || !HEX_SIG_PATTERN.test(signatureHex)) {
    return null;
  }

  const userId = Number(userIdStr);
  if (!Number.isSafeInteger(userId) || userId < 1) return null;

  return { userId, signatureHex };
}

export function verifyDaemonKey(
  token: string,
  expectedUserId: number,
  expectedSessionVersion: number
): boolean {
  const parsed = parseDaemonKey(token);
  if (!parsed || parsed.userId !== expectedUserId) return false;
  if (!process.env.SESSION_SECRET) return false;

  const expected = deriveDaemonKey(expectedUserId, expectedSessionVersion);
  const expectedBuf = Buffer.from(expected, "hex");
  const providedBuf = Buffer.from(parsed.signatureHex, "hex");
  if (expectedBuf.length !== providedBuf.length) return false;

  return timingSafeEqual(expectedBuf, providedBuf);
}
