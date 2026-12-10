#!/usr/bin/env node
/**
 * Release screen tour: every seller page (with realistic data and as a brand-new seller), every
 * admin page, the public site, auth, /track and /pay — at 390×844, 360×800 and 1440×900.
 * Saves a PNG per page and size, and prints layout problems (sideways scroll, elements past the
 * edge, tap targets under 36px, clipped text) and console / HTTP errors.
 *
 *   restart-dev.sh, then seed: seed-analytics-demo.mjs, seed-shipping-demo.mjs, seed-admin-demo.mjs
 *   BASE_URL=http://localhost:3120 node scripts/e2e/release-ui.mjs <outDir> [filter] [sizes=390,360,1440]
 *
 * A brand-new seller is signed up on the fly for the empty states (dev server: the OTP code comes
 * back in the response; production build: pass SERVER_LOG so it is read from the console SMS log). Never point it at a real database.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { launchBrowser } from "./cdp.mjs";
import { BASE, Client } from "./lib.mjs";

const outDir = path.resolve(process.argv[2] || "screenshots");
const filter = process.argv[3] && process.argv[3] !== "all" ? new RegExp(process.argv[3]) : null;
const wanted = (process.argv[4] || "390,360,1440").split(",");
mkdirSync(outDir, { recursive: true });
const rnd = () => String(Math.floor(1_000_000 + Math.random() * 8_999_999));

// --- data to point detail pages at --------------------------------------------------------
const seller = new Client("tour", { "x-forwarded-for": "10.7.7.7" });
await seller.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" });
const orders = (await seller.get("/api/orders?limit=100")).data.items;
const byStatus = (s) => orders.find((o) => o.status === s)?.id ?? orders[0]?.id;
const customers = (await seller.get("/api/customers?limit=50")).data.items;
const returns = (await seller.get("/api/returns?limit=20")).data?.items ?? [];
const ship = (await seller.get("/api/shipping?tab=delivered")).data?.shipments ?? [];
const trackOf = async (id) => (await seller.get(`/api/returns/order/${id}`)).data?.trackUrl?.split("/").pop();
const deliveredId = byStatus("delivered");
const pendingId = byStatus("pending");
const trackToken = deliveredId ? await trackOf(deliveredId) : null;
const payToken = pendingId ? await trackOf(pendingId) : null;

const admin = new Client("tour-admin", { "x-forwarded-for": "10.7.7.8" });
await admin.post("/api/auth/login", { emailOrPhone: "admin@karobar.shop", password: "Demo1234" });
const sellers = (await admin.get("/api/admin/sellers?limit=20")).data?.items ?? [];
const invoices = (await admin.get("/api/admin/invoices?limit=5")).data?.items ?? [];
const sellerId = sellers.find((s) => s.businessName?.includes("Ayesha"))?.id ?? sellers[0]?.id;

// A brand-new seller for empty states.
const fresh = new Client("fresh", { "x-forwarded-for": `10.7.${Math.floor(Math.random() * 200)}.9` });
const freshPhone = `0312${rnd()}`;
const otp = await fresh.post("/api/auth/otp/request", { phone: freshPhone, purpose: "signup" });
// Dev servers return the code; production builds log it (console SMS) in SERVER_LOG.
let code = otp.data?.devCode;
if (!code && process.env.SERVER_LOG) {
  await new Promise((r) => setTimeout(r, 500));
  const e164 = `+92${freshPhone.slice(1)}`;
  code = readFileSync(process.env.SERVER_LOG, "utf8").split("\n").filter((l) => l.includes(`[sms:console] to ${e164}`)).at(-1)?.match(/\b(\d{6})\b/)?.[1];
}
const freshEmail = `new${rnd()}@example.com`;
await fresh.post("/api/auth/otp/verify", { purpose: "signup", phone: freshPhone, code, fullName: "Naya Seller", businessName: "Naya Store", email: freshEmail, password: "Demo1234" });

const SELLER = [
  ["home", "/dashboard"],
  ["orders", "/dashboard/orders"],
  ["order-new", "/dashboard/orders/new"],
  ["order-pending", `/dashboard/orders/${pendingId}`],
  ["order-delivered", `/dashboard/orders/${deliveredId}`],
  ["order-shipped", `/dashboard/orders/${byStatus("shipped")}`],
  ["inbox", "/dashboard/inbox"],
  ["products", "/dashboard/products"],
  ["customers", "/dashboard/customers"],
  ["customer-detail", `/dashboard/customers/${customers[0]?.id}`],
  ["shipping", "/dashboard/shipping"],
  ["shipping-problems", "/dashboard/shipping?tab=problems"],
  ["shipping-calculator", "/dashboard/shipping/calculator"],
  ["shipping-settings", "/dashboard/shipping/settings"],
  ["payments", "/dashboard/payments"],
  ["payments-cod", "/dashboard/payments?tab=cod"],
  ["returns", "/dashboard/returns"],
  ["return-detail", returns[0] ? `/dashboard/returns/${returns[0].id}` : "/dashboard/returns"],
  ["reports", "/dashboard/reports"],
  ["ai-agent", "/dashboard/ai-agent"],
  ["channels", "/dashboard/channels"],
  ["channel-whatsapp", "/dashboard/channels/whatsapp"],
  ["notifications", "/dashboard/notifications"],
  ["settings", "/dashboard/settings"],
  ["settings-billing", "/dashboard/settings?tab=billing"],
  ["label", ship[0] ? `/print/label/${ship[0].id}` : "/dashboard/shipping"],
];
const EMPTY = [
  ["new-onboarding", "/dashboard/onboarding"],
  ["new-home", "/dashboard"],
  ["new-orders", "/dashboard/orders"],
  ["new-products", "/dashboard/products"],
  ["new-inbox", "/dashboard/inbox"],
  ["new-customers", "/dashboard/customers"],
  ["new-shipping", "/dashboard/shipping"],
  ["new-payments", "/dashboard/payments"],
  ["new-returns", "/dashboard/returns"],
  ["new-reports", "/dashboard/reports"],
  ["new-notifications", "/dashboard/notifications"],
  ["new-channels", "/dashboard/channels"],
];
const ADMIN = [
  ["admin-overview", "/admin"],
  ["admin-sellers", "/admin/sellers"],
  ["admin-seller", `/admin/sellers/${sellerId}`],
  ["admin-seller-plan", `/admin/sellers/${sellerId}/plan`],
  ["admin-leads", "/admin/leads"],
  ["admin-invites", "/admin/invites"],
  ["admin-invite-new", "/admin/invites/new"],
  ["admin-billing", "/admin/billing"],
  ["admin-invoice", invoices[0] ? `/admin/invoices/${invoices[0].id}` : "/admin/billing"],
  ["admin-charges", "/admin/charges"],
  ["admin-finance", "/admin/finance"],
  ["admin-activity", "/admin/activity"],
];
const PUBLIC = [
  ["landing", "/"],
  ["contact", "/contact"],
  ["privacy", "/privacy"],
  ["terms", "/terms"],
  ["login", "/auth/login"],
  ["register", "/auth/register"],
  ["track", trackToken ? `/track/${trackToken}` : "/track/x"],
  ["pay", payToken ? `/pay/${payToken}` : "/pay/x"],
  ["track-notfound", "/track/not-a-real-token-123456"],
];

const SIZES = [
  ["390", 390, 844],
  ["360", 360, 800],
  ["1440", 1440, 900],
].filter(([n]) => wanted.includes(n));

const browser = await launchBrowser();
const report = [];
async function tour(page, list) {
  for (const [sizeName, w, h] of SIZES) {
    await page.setViewport(w, h);
    for (const [name, url] of list) {
      if (filter && !filter.test(name)) continue;
      page.errors = [];
      page.console = [];
      let issues = [];
      try {
        await page.goto(BASE + url);
        await new Promise((r) => setTimeout(r, 500));
        await page.settle();
        await page.screenshot(path.join(outDir, `${name}-${sizeName}.png`));
        issues = await page.layoutIssues();
      } catch (error) {
        issues = [`script error: ${error.message}`];
      }
      const errors = [...page.errors, ...page.console];
      report.push({ name, size: sizeName, url, issues, errors });
      const flag = issues.length || errors.length ? "!!" : "ok";
      console.log(`${flag} ${name}-${sizeName}${issues.length ? `\n    ${issues.join("\n    ")}` : ""}${errors.length ? `\n    ERR ${errors.join("\n    ERR ")}` : ""}`);
    }
  }
}
try {
  const anon = await browser.newPage();
  await tour(anon, PUBLIC);
  const p = await browser.newPage();
  await p.login(BASE, "demo@karobar.shop");
  await tour(p, SELLER);
  const n = await browser.newPage();
  await n.login(BASE, freshEmail);
  await tour(n, EMPTY);
  const a = await browser.newPage();
  await a.login(BASE, "admin@karobar.shop", "Demo1234", "/admin");
  await tour(a, ADMIN);
} finally {
  await browser.close();
}
writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
const bad = report.filter((r) => r.issues.length || r.errors.length);
console.log(`\n${report.length} screens, ${bad.length} with problems. PNGs and report.json in ${outDir}`);
