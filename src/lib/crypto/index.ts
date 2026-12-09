import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { normalizePhone } from "@/lib/phone";

const VERSION = "v1";
const DEV_FALLBACK_SECRET = "karobar-dev-only-data-encryption-key-do-not-use-in-production";

let cachedKey: { source: string; key: Buffer } | null = null;

/**
 * 32-byte key from DATA_ENCRYPTION_KEY. Accepts 64 hex chars or base64 of 32 bytes;
 * any other string is hashed with SHA-256. Outside production a dev fallback is used when unset.
 */
function getKey(): Buffer {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (!raw && process.env.NODE_ENV === "production") {
    throw new Error("DATA_ENCRYPTION_KEY is required in production");
  }
  const source = raw || DEV_FALLBACK_SECRET;
  if (cachedKey?.source === source) return cachedKey.key;

  let key: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(source)) {
    key = Buffer.from(source, "hex");
  } else {
    const b64 = Buffer.from(source, "base64");
    key = b64.length === 32 && /^[A-Za-z0-9+/=_-]+$/.test(source) ? b64 : createHash("sha256").update(source).digest();
  }
  cachedKey = { source, key };
  return key;
}

/** Encrypts a UTF-8 string with AES-256-GCM. Output: `v1:<iv>:<tag>:<ciphertext>` (base64url parts). */
export function encrypt(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(":");
}

/** Decrypts a value produced by `encrypt`. Throws if the payload was tampered with or the key is wrong. */
export function decrypt(payload: string): string {
  const [version, iv, tag, data] = payload.split(":");
  if (version !== VERSION || !iv || !tag || data === undefined) {
    throw new Error("Invalid encrypted payload");
  }
  const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

export function isEncrypted(value: unknown): value is string {
  return typeof value === "string" && /^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]*$/.test(value);
}

/** Encrypts null/undefined-safe. */
export function encryptOptional(value: string | null | undefined): string | null {
  return value == null || value === "" ? null : encrypt(value);
}

/** Decrypts if the value looks encrypted, otherwise returns it as-is (handles legacy plaintext). */
export function decryptMaybe(value: string | null | undefined): string | null {
  if (value == null) return null;
  return isEncrypted(value) ? decrypt(value) : value;
}

/** Keyed, deterministic hash (HMAC-SHA256, hex) for lookups on encrypted values. */
export function hmac(value: string, purpose = "lookup"): string {
  return createHmac("sha256", getKey()).update(`${purpose}:${value}`).digest("hex");
}

/**
 * Deterministic lookup hash of a phone number. The number is normalized to E.164 first,
 * so `03001234567` and `+923001234567` hash identically.
 */
export function hashPhone(phone: string): string {
  const normalized = normalizePhone(phone) ?? phone.trim();
  return hmac(normalized, "phone");
}

/** SHA-256 hex of a token (invite tokens, OTP codes). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** URL-safe random token. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
