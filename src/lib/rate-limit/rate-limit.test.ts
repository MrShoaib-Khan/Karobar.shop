import { describe, expect, it } from "vitest";

import { enforceRateLimit, rateLimit, resetRateLimit } from ".";

describe("rateLimit", () => {
  it("allows up to the limit then blocks", async () => {
    const key = `test:${Math.random()}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await rateLimit(key, 3, 60));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
    expect(results[0].resetAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("keys are independent", async () => {
    const a = await rateLimit("k:a", 1, 60);
    const b = await rateLimit("k:b", 1, 60);
    expect(a.allowed && b.allowed).toBe(true);
  });

  it("enforceRateLimit throws 429 and reset clears", async () => {
    const key = "k:enforce";
    await enforceRateLimit(key, 1, 60);
    await expect(enforceRateLimit(key, 1, 60)).rejects.toMatchObject({ status: 429 });
    await resetRateLimit(key);
    await expect(enforceRateLimit(key, 1, 60)).resolves.toMatchObject({ allowed: true });
  });
});
