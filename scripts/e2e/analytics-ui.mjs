#!/usr/bin/env node
/**
 * Screenshots of the Phase 4A screens at 390×844, 360×800 and 1440×900 (full page) and a layout
 * check (sideways scroll, small tap targets, console errors). Run after seed-analytics-demo.mjs:
 *
 *   BASE_URL=http://localhost:3141 OUT=/tmp/shots node scripts/e2e/analytics-ui.mjs [only-name-filter]
 *
 * NEW_SELLER (default new@karobar.shop) is screenshotted for the brand-new dashboard when it exists.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";

import { launchBrowser } from "./cdp.mjs";

const BASE = process.env.BASE_URL || "http://localhost:3141";
const OUT = process.env.OUT || path.join(process.env.TMPDIR || "/tmp", "analytics-shots");
const NEW_SELLER = process.env.NEW_SELLER || "new@karobar.shop";
const only = process.argv[2];
mkdirSync(OUT, { recursive: true });

const SIZES = [
  [390, 844],
  [360, 800],
  [1440, 900],
];
const TABS = ["sales", "orders", "products", "customers", "agent", "shipping", "money"];
const SHOTS = [
  { name: "home", path: "/dashboard" },
  { name: "home-new", path: "/dashboard", as: NEW_SELLER },
  ...TABS.map((t) => ({ name: `reports-${t}`, path: `/dashboard/reports${t === "sales" ? "" : `?tab=${t}`}` })),
  { name: "bell", path: "/dashboard/orders", bell: true, viewport: true },
  { name: "notifications", path: "/dashboard/notifications" },
  { name: "settings-notifications", path: "/dashboard/settings?tab=notifications" },
].filter((s) => !only || s.name.includes(only));

const browser = await launchBrowser();
const problems = [];
try {
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ width: w, height: h });
    let who = null;
    for (const shot of SHOTS) {
      const as = shot.as ?? "demo@karobar.shop";
      if (who !== as) {
        await page.goto(`${BASE}/api/dev/login?as=${encodeURIComponent(as)}&next=${encodeURIComponent(shot.path)}`);
        who = as;
      } else await page.goto(BASE + shot.path);
      await page.waitFor("!document.querySelector('.animate-pulse')", { timeout: 30_000, label: "content loaded" }).catch(() => {});
      await new Promise((r) => setTimeout(r, 600));
      if (shot.bell) {
        await page.click('button[aria-haspopup="dialog"]');
        await new Promise((r) => setTimeout(r, 900));
      }
      const file = path.join(OUT, `${shot.name}-${w}.png`);
      await page.screenshot(file, { fullPage: !shot.viewport });
      const issues = await page.layoutIssues();
      if (issues.length || page.errors.length) problems.push({ shot: `${shot.name}-${w}`, issues, errors: page.errors.splice(0) });
      console.log(`saved ${file}`);
    }
  }
} finally {
  await browser.close();
}
if (problems.length) console.log(JSON.stringify(problems, null, 2));
