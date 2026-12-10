import { describe, expect, it } from "vitest";

import { code128Values, code128Widths } from "./barcode";

describe("Code 128 B", () => {
  it("adds start B, a mod-103 checksum and stop", () => {
    // 104 + P(48)·1 + J(42)·2 + J·3 + 1(17)·4 + 2(18)·5 + 3(19)·6 + C(35)·7 = 879 → 879 mod 103 = 55
    expect(code128Values("PJJ123C")).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
  });

  it("every symbol is 11 modules, the stop 13", () => {
    const widths = code128Widths("TEST-LEOPARDS-123456789");
    expect(widths.reduce((a, b) => a + b, 0)).toBe(11 * (23 + 2) + 13);
    expect(widths.length % 2).toBe(1); // starts and ends with a bar
  });
});
