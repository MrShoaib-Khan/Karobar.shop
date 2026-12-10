/** Every cron route handler must be scheduled in vercel.json (and every schedule must be valid). */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");
const CRON_DIR = path.join(ROOT, "src/app/(backend)/api/cron");

function cronRoutes(dir = CRON_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return cronRoutes(full);
    return e.name === "route.ts" ? ["/api/cron/" + path.relative(CRON_DIR, dir).split(path.sep).join("/")] : [];
  });
}

const vercel = JSON.parse(readFileSync(path.join(ROOT, "vercel.json"), "utf8")) as { crons: { path: string; schedule: string }[] };

describe("vercel.json crons", () => {
  it("schedules every /api/cron route", () => {
    const scheduled = new Set(vercel.crons.map((c) => c.path));
    const routes = cronRoutes();
    expect(routes).toEqual(expect.arrayContaining(["/api/cron/orders/sla", "/api/cron/payments/cod-overdue", "/api/cron/channels/retry", "/api/cron/shipping/sync"]));
    expect(routes.filter((r) => !scheduled.has(r))).toEqual([]);
  });

  it("uses 5-field cron expressions without duplicates", () => {
    for (const c of vercel.crons) expect(c.schedule.split(" "), c.path).toHaveLength(5);
    expect(new Set(vercel.crons.map((c) => c.path)).size).toBe(vercel.crons.length);
  });
});
