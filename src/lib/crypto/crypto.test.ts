import { describe, expect, it } from "vitest";

import { decrypt, decryptMaybe, encrypt, hashPhone, hashToken, isEncrypted } from ".";

describe("crypto", () => {
  it("round-trips with AES-256-GCM", () => {
    const secret = "House 12, Street 4, DHA Lahore — 03001234567";
    const enc = encrypt(secret);
    expect(enc).not.toContain("DHA");
    expect(isEncrypted(enc)).toBe(true);
    expect(decrypt(enc)).toBe(secret);
    expect(encrypt(secret)).not.toBe(enc); // random IV
  });

  it("detects tampering", () => {
    const enc = encrypt("hello");
    const parts = enc.split(":");
    parts[3] = Buffer.from("HELLO").toString("base64url");
    expect(() => decrypt(parts.join(":"))).toThrow();
  });

  it("decryptMaybe passes plaintext through", () => {
    expect(decryptMaybe("plain")).toBe("plain");
    expect(decryptMaybe(null)).toBeNull();
    expect(decryptMaybe(encrypt("x"))).toBe("x");
  });

  it("hashPhone is deterministic across formats", () => {
    expect(hashPhone("03001234567")).toBe(hashPhone("+923001234567"));
    expect(hashPhone("0300-1234567")).toBe(hashPhone("+92 300 1234567"));
    expect(hashPhone("03001234567")).not.toBe(hashPhone("03001234568"));
    expect(hashPhone("03001234567")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashToken", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).not.toBe("abc");
  });
});
