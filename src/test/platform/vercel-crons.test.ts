/**
 * Every cron route handler must be scheduled: daily jobs in vercel.json (Vercel Hobby allows only
 * once-a-day crons), frequent jobs in the free GitHub Actions scheduler
 * (.github/workflows/scheduler.yml). Each route is scheduled in exactly one place.
 */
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
const workflow = readFileSync(path.join(ROOT, ".github/workflows/scheduler.yml"), "utf8");

/** Cron strings under `on.schedule` and the job paths each one runs (from the `case` mapping). */
const workflowSchedules = [...workflow.matchAll(/^\s+- cron: "([^"]+)"/gm)].map((m) => m[1]);
const workflowMapping = new Map(
  [...workflow.matchAll(/^\s+"([^"]+)"\) paths="([^"]+)" ;;/gm)].map((m) => [m[1], m[2].split(" ").map((p) => `/api/cron/${p}`)])
);

describe("cron schedules", () => {
  it("schedules every /api/cron route exactly once (vercel.json or the GitHub scheduler)", () => {
    const routes = cronRoutes();
    expect(routes).toEqual(expect.arrayContaining(["/api/cron/orders/sla", "/api/cron/payments/cod-overdue", "/api/cron/channels/retry", "/api/cron/shipping/sync"]));
    const inVercel = vercel.crons.map((c) => c.path);
    const inWorkflow = [...workflowMapping.values()].flat();
    expect(routes.filter((r) => !inVercel.includes(r) && !inWorkflow.includes(r))).toEqual([]);
    expect(inVercel.filter((r) => inWorkflow.includes(r))).toEqual([]);
    for (const r of [...inVercel, ...inWorkflow]) expect(routes, r).toContain(r);
  });

  it("keeps vercel.json to valid once-a-day crons so it deploys on Vercel Hobby", () => {
    for (const c of vercel.crons) {
      const fields = c.schedule.split(" ");
      expect(fields, c.path).toHaveLength(5);
      expect(fields[0], `${c.path} minute`).toMatch(/^\d+$/);
      expect(fields[1], `${c.path} hour`).toMatch(/^\d+$/);
    }
    expect(new Set(vercel.crons.map((c) => c.path)).size).toBe(vercel.crons.length);
  });

  it("maps every GitHub schedule to its jobs, and every job is offered in Run workflow", () => {
    expect(workflowSchedules.length).toBeGreaterThan(0);
    expect([...workflowMapping.keys()].sort()).toEqual([...workflowSchedules].sort());
    for (const r of cronRoutes()) expect(workflow, r).toContain(`- ${r.replace("/api/cron/", "")}\n`);
  });
});
