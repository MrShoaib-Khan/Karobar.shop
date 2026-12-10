#!/usr/bin/env node
/**
 * Screenshots the Phase 3 screens (order detail in each shipping / payment / returns state, the
 * Shipping, Payments and Returns pages, the public /track and /pay pages) at 390×844, 360×800 and
 * 1440×900, and reports layout problems, console errors and broken internal links.
 *
 *   BASE_URL=http://localhost:3310 node scripts/e2e/phase3-ui.mjs <outDir> [filter]
 *
 * Needs a dev-memory server with seed-demo-data.mjs, seed-shipping-demo.mjs and
 * phase3-journey.mjs already run (they create orders in every state).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { launchBrowser } from "./cdp.mjs";
import { BASE, Client } from "./lib.mjs";

const outDir = path.resolve(process.argv[2] || "screenshots/phase3");
const filter = process.argv[3] ? new RegExp(process.argv[3]) : null;
mkdirSync(outDir, { recursive: true });

const api = new Client("p3-ui", { "x-forwarded-for": "10.7.7.8" });
await api.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" });
const orders = (await api.get("/api/orders?limit=100")).data.items;
const details = await Promise.all(orders.map(async (o) => (await api.get(`/api/orders/${o.id}`)).data));
const pick = (fn) => details.find(fn)?.id;
const tokenOf = async (id) => (id ? (await api.get(`/api/returns/order/${id}`)).data.trackUrl.split("/").pop() : null);
const shipmentOf = async (id) => (await api.get(`/api/shipping/orders/${id}`)).data?.current;

// Order states across the three modules.
const states = {
  "order-to-book": pick((o) => o.status === "confirmed" && !o.shipmentId),
  "order-booked": pick((o) => o.status === "processing" && o.shipmentId),
  "order-in-transit": pick((o) => o.status === "shipped" && o.shipmentId),
  "order-pending": pick((o) => o.status === "pending"),
};
for (const o of details.filter((d) => d.status === "return_initiated" && d.shipmentId && !d.deliveredAt)) {
  const s = await shipmentOf(o.id);
  if (s?.needsDecision && !states["order-failed-delivery"]) states["order-failed-delivery"] = o.id;
}
states["order-delivered-cod"] = pick((o) => o.status === "delivered" && o.paymentMethod === "cod" && o.shipmentId && o.amountRefunded === 0);
states["order-partly-refunded"] = pick((o) => o.paymentStatus === "partially_refunded" && o.status === "delivered");
states["order-returned-courier"] = pick((o) => o.status === "returned" && !o.deliveredAt);
states["order-cancelled-refunded"] = pick((o) => o.status === "cancelled" && o.paymentStatus === "refunded");
states["order-partly-paid"] = pick((o) => o.paymentStatus === "partially_paid");

const returns = (await api.get("/api/returns?tab=completed")).data?.items ?? [];
const prepaidDue = pick((o) => o.paymentMethod !== "cod" && o.paymentStatus === "unpaid" && !["cancelled", "returned"].includes(o.status));

const PAGES = [
  ...Object.entries(states)
    .filter(([, id]) => id)
    .map(([name, id]) => [name, `/dashboard/orders/${id}`]),
  ["shipping", "/dashboard/shipping"],
  ["shipping-problems", "/dashboard/shipping?tab=problems"],
  ["payments", "/dashboard/payments"],
  ["payments-cod", "/dashboard/payments?tab=cod"],
  ["payments-ledger", "/dashboard/payments?tab=ledger"],
  ["returns", "/dashboard/returns"],
  ["returns-refunds", "/dashboard/returns?tab=refunds"],
  ...(returns[0] ? [["return-detail", `/dashboard/returns/${returns[0].id}`]] : []),
  ["track-delivered", `/track/${await tokenOf(states["order-partly-refunded"] ?? states["order-delivered-cod"])}`],
  ["track-in-transit", `/track/${await tokenOf(states["order-in-transit"])}`],
  ["track-failed", `/track/${await tokenOf(states["order-failed-delivery"])}`],
  ...(prepaidDue ? [["track-pay-due", `/track/${await tokenOf(prepaidDue)}`], ["pay", `/pay/${await tokenOf(prepaidDue)}`]] : []),
  ...(states["order-partly-paid"] ? [["pay-partly-paid", `/pay/${await tokenOf(states["order-partly-paid"])}`]] : []),
];
console.log("states:", Object.fromEntries(Object.entries(states).map(([k, v]) => [k, Boolean(v)])), "prepaidDue:", Boolean(prepaidDue));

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
      try {
        await page.goto(BASE + url);
        await new Promise((r) => setTimeout(r, 500));
        await page.settle();
        await page.screenshot(path.join(outDir, `${name}-${sizeName}.png`), { maxHeight: 4200 });
        issues = await page.layoutIssues();
        links = await page.eval(`[...document.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href'))`);
      } catch (error) {
        issues = [`script error: ${error.message}`];
      }
      report.push({ name, size: sizeName, url, issues, errors: [...page.errors, ...page.console], links });
      const flag = issues.length || page.errors.length || page.console.length ? "!!" : "ok";
      console.log(`${flag} ${name}-${sizeName}${issues.length ? `\n    ${issues.join("\n    ")}` : ""}${page.errors.length + page.console.length ? `\n    ERR ${[...page.errors, ...page.console].join("\n    ERR ")}` : ""}`);
    }
  }
} finally {
  await browser.close();
}

const links = [...new Set(report.flatMap((r) => r.links))].filter((l) => !l.startsWith("/api/") && !l.startsWith("/print/"));
const broken = [];
for (const l of links) {
  const r = await api.get(l.split("#")[0], { raw: true });
  if (r.status >= 400) broken.push(`${l} → ${r.status}`);
}
console.log(`\nChecked ${links.length} internal links; broken: ${broken.length ? broken.join(", ") : "none"}`);
writeFileSync(path.join(outDir, "report.json"), JSON.stringify({ pages: PAGES, report, broken }, null, 2));
