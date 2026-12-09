#!/usr/bin/env node
/**
 * Takes a screenshot with headless Chrome.
 *
 *   node scripts/screenshot.mjs <url> <out.png> [width=1440] [height=900] [--as <email|phone>]
 *
 * --as signs in first through the dev-only /api/dev/login route (needs `npm run dev:memory`
 * or ENABLE_DEV_LOGIN=1 with a non-production server), e.g.
 *   node scripts/screenshot.mjs http://localhost:3000/dashboard /tmp/dash.png 390 844 --as demo@karobar.shop
 *
 * --impersonate <seller email|phone> (with an admin in --as) shows the admin "viewing as" session.
 * CHROME_PATH overrides the browser (default /usr/bin/google-chrome).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const asIndex = args.indexOf("--as");
const impIndex = args.indexOf("--impersonate");
const as = asIndex >= 0 ? args[asIndex + 1] : null;
const impersonate = impIndex >= 0 ? args[impIndex + 1] : null;
const skip = new Set([asIndex, impIndex].filter((i) => i >= 0).flatMap((i) => [i, i + 1]));
const positional = args.filter((_, i) => !skip.has(i));
const [url, out, width = "1440", height = "900"] = positional;

if (!url || !out) {
  console.error("Usage: node scripts/screenshot.mjs <url> <out.png> [width] [height] [--as <email|phone>]");
  process.exit(1);
}

let target = url;
if (as) {
  const u = new URL(url);
  target = `${u.origin}/api/dev/login?as=${encodeURIComponent(as)}&next=${encodeURIComponent(u.pathname + u.search)}${impersonate ? `&impersonate=${encodeURIComponent(impersonate)}` : ""}`;
}

const profile = mkdtempSync(path.join(tmpdir(), "karobar-shot-"));
try {
  execFileSync(
    process.env.CHROME_PATH || "/usr/bin/google-chrome",
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`,
      "--virtual-time-budget=10000",
      `--screenshot=${path.resolve(out)}`,
      target,
    ],
    { stdio: ["ignore", "ignore", "pipe"], timeout: 60_000 }
  );
  console.log(`Saved ${path.resolve(out)} (${width}x${height})`);
} finally {
  rmSync(profile, { recursive: true, force: true });
}
