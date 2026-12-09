#!/usr/bin/env node
/**
 * Screenshots every dashboard page at phone and desktop sizes and reports layout problems
 * (sideways scroll, elements past the edge, tiny tap targets) and console/HTTP errors.
 *
 *   BASE_URL=http://localhost:3110 node scripts/e2e/ui-tour.mjs <outDir> [filter]
 *
 * Needs a server on an in-memory DB (restart-dev.sh; NEXT_MODE=start for a production build)
 * with data from seed-demo-data.mjs.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";

import { launchBrowser } from "./cdp.mjs";
import { BASE, Client } from "./lib.mjs";

const outDir = path.resolve(process.argv[2] || "screenshots");
const filter = process.argv[3] ? new RegExp(process.argv[3]) : null;
mkdirSync(outDir, { recursive: true });

const api = new Client("tour", { "x-forwarded-for": "10.7.7.7" });
await api.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" });
const orders = (await api.get("/api/orders?limit=50")).data.items;
const byStatus = (s) => orders.find((o) => o.status === s)?.id;
const customers = (await api.get("/api/customers?limit=50")).data.items;

const PAGES = [
  ["home", "/dashboard"],
  ["products", "/dashboard/products"],
  ["products-lowstock", "/dashboard/products?lowStock=1"],
  ["orders", "/dashboard/orders"],
  ["orders-returned", "/dashboard/orders?status=returned"],
  ["orders-empty-search", "/dashboard/orders?search=zzzzzz"],
  ["order-new", "/dashboard/orders/new"],
  ["order-pending", `/dashboard/orders/${byStatus("pending")}`],
  ["order-shipped", `/dashboard/orders/${byStatus("shipped")}`],
  ["order-cancelled", `/dashboard/orders/${byStatus("cancelled")}`],
  ["order-notfound", "/dashboard/orders/64b000000000000000000001"],
  ["customers", "/dashboard/customers"],
  ["customer-detail", `/dashboard/customers/${customers.find((c) => c.name === "Nida Farooq")?.id}`],
  ["customer-blocked", `/dashboard/customers/${customers.find((c) => c.isBlocked || c.blocked)?.id ?? customers[0].id}`],
  ["settings", "/dashboard/settings"],
  ["onboarding", "/dashboard/onboarding"],
  ["inbox", "/dashboard/inbox"],
  ["channels", "/dashboard/channels"],
  ["ai-agent", "/dashboard/ai-agent"],
  ["payments", "/dashboard/payments"],
  ["shipping", "/dashboard/shipping"],
  ["returns", "/dashboard/returns"],
  ["reports", "/dashboard/reports"],
];

const SIZES = [
  ["390", 390, 844],
  ["360", 360, 800],
  ["1440", 1440, 900],
];

const browser = await launchBrowser();
const report = [];
try {
  const page = await browser.newPage({ width: 390, height: 844 });
  await page.login(BASE, "demo@karobar.shop");
  for (const [sizeName, w, h] of SIZES) {
    await page.setViewport(w, h);
    for (const [name, url] of PAGES) {
      if (filter && !filter.test(name)) continue;
      page.errors = [];
      page.console = [];
      let issues = [];
      let links = [];
      const started = Date.now();
      try {
        await page.goto(BASE + url);
        await new Promise((r) => setTimeout(r, 400));
        await page.settle();
        await page.screenshot(path.join(outDir, `${name}-${sizeName}.png`));
        issues = await page.layoutIssues();
        links = await page.eval(`[...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href'))`);
      } catch (error) {
        issues = [`script error: ${error.message}`];
      }
      report.push({ name, size: sizeName, url, issues, errors: [...page.errors, ...page.console], links });
      const flag = issues.length || page.errors.length || page.console.length ? "!!" : "ok";
      console.log(`${flag} ${name}-${sizeName} (${((Date.now() - started) / 1000).toFixed(1)}s)${issues.length ? `\n    ${issues.join("\n    ")}` : ""}${page.errors.length + page.console.length ? `\n    ERR ${[...page.errors, ...page.console].join("\n    ERR ")}` : ""}`);
    }
  }
} finally {
  await browser.close();
}

// Every internal link on every page must resolve (no 404s).
const links = [...new Set(report.flatMap((r) => r.links))].filter((l) => !l.startsWith("/api/"));
const broken = [];
for (const l of links) {
  const r = await api.get(l.split("#")[0], { raw: true });
  if (r.status >= 400) broken.push(`${l} → ${r.status}`);
}
console.log(`\nChecked ${links.length} internal links; broken: ${broken.length ? broken.join(", ") : "none"}`);
