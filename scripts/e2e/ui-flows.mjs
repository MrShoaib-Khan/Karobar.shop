#!/usr/bin/env node
/**
 * Clicks through the Phase 1 seller journeys in headless Chrome like a real seller on a phone
 * (390×844) and takes a screenshot of every modal/sheet on the way.
 *
 *   BASE_URL=http://localhost:3110 SERVER_LOG=$TMPDIR/karobar-dev.log node scripts/e2e/ui-flows.mjs <outDir> [flow]
 *
 * OTP codes come from the dev UI (dev server) or from the `[sms:console]` lines in SERVER_LOG
 * (production build started with SMS_PROVIDER=console). Needs seed-demo-data.mjs for the demo seller.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { launchBrowser } from "./cdp.mjs";
import { BASE, Client, check, pngBytes, section, summary } from "./lib.mjs";

const outDir = path.resolve(process.argv[2] || "screenshots");
const only = process.argv[3];
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = () => String(Math.floor(1_000_000 + Math.random() * 8_999_999));
const pngPath = path.join(outDir, "upload.png");
(await import("node:fs")).writeFileSync(pngPath, pngBytes());

function latestCode(phoneE164) {
  const log = readFileSync(process.env.SERVER_LOG, "utf8");
  const lines = log.split("\n").filter((l) => l.includes(`[sms:console] to ${phoneE164}`));
  const m = lines.at(-1)?.match(/\b(\d{6})\b/);
  return m?.[1];
}

async function otpCode(page, phoneE164) {
  await sleep(800);
  const dev = await page.eval(`(() => { const b = [...document.querySelectorAll('button')].find(b => /^\\d{6}$/.test(b.innerText.trim())); return b ? b.innerText.trim() : null; })()`);
  return dev ?? latestCode(phoneE164);
}

const browser = await launchBrowser();
let page;
let shotN = 0;
const shot = async (name, opts) => {
  shotN++;
  const file = path.join(outDir, `flow-${String(shotN).padStart(2, "0")}-${name}-${page.width}.png`);
  await page.screenshot(file, opts);
  const issues = await page.layoutIssues().catch(() => []);
  if (issues.length) console.log(`   layout ${name}: ${issues.join(" | ")}`);
  return file;
};
const has = async (text) => (await page.text()).toLowerCase().includes(text.toLowerCase());
const waitText = (text, timeout = 15_000) =>
  page.waitFor(`document.body && document.body.innerText.toLowerCase().includes(${JSON.stringify(text.toLowerCase())})`, { timeout, label: `text "${text}"` });

try {
  page = await browser.newPage({ width: 390, height: 844 });

  // -------------------------------------------------------------------------
  if (!only || only === "signup") {
    section("UI: sign up by OTP → onboarding → settings → logout → login");
    const phoneLocal = `0312${rnd()}`;
    const phoneE164 = `+92${phoneLocal.slice(1)}`;
    const email = `ui${rnd()}@example.com`;
    await page.goto(`${BASE}/auth/register`);
    await shot("register");
    await page.type("Your name", "Rabia Yousaf", { label: true });
    await page.type("Business name", "Rabia Bakes", { label: true });
    await page.type("Phone number", phoneLocal, { label: true });
    await page.type("Email (optional)", email, { label: true });
    await page.type("Password (optional)", "Secret123", { label: true });
    await page.click("button[type=submit]");
    await waitText("6-digit code");
    await shot("register-otp");
    const code = await otpCode(page, phoneE164);
    check("sign-up OTP code available", /^\d{6}$/.test(code ?? ""), code);
    await page.type("6-digit code", code, { label: true });
    await page.click("button[type=submit]");
    await page.waitFor("location.pathname === '/dashboard/onboarding'", { label: "onboarding page" });
    await page.settle();
    await shot("onboarding-1");

    // Step 1
    await page.click("Food", { text: true });
    await page.click("button[type=submit]");
    await waitText("Where is your business");
    // Step 2
    await page.type("City", "Lahore", { label: true });
    await page.select("Province", "Punjab");
    await page.type("Shop or pickup address", "12 Main Boulevard, Gulberg", { label: true });
    await shot("onboarding-2");
    await page.click("Continue", { text: true });
    await waitText("Add your first product");
    // Step 3 → real product
    await page.type("Product name", "Chocolate Fudge Cake", { label: true });
    await page.type("Price", "2500", { label: true });
    await page.type("In stock", "8", { label: true });
    await shot("onboarding-3");
    await page.click("Save product", { text: true });
    await waitText("Connect WhatsApp or Instagram");
    await shot("onboarding-4");
    await page.click("Skip for now", { text: true });
    await page.waitFor("location.pathname === '/dashboard'", { label: "dashboard after onboarding" });
    await page.settle();
    check("onboarding banner gone after finishing", !(await has("finish setting up")) && !(await has("Finish setup")), (await page.text()).slice(0, 400));
    await page.goto(`${BASE}/dashboard/products`);
    check("onboarding product visible in Products", await has("Chocolate Fudge Cake"));

    // Settings
    await page.goto(`${BASE}/dashboard/settings`);
    await shot("settings-profile");
    await page.type("About your business", "Fresh cakes to order", { label: true });
    await page.upload("input[type=file]", [pngPath]);
    await sleep(1500);
    await page.click("Save", { text: true });
    await sleep(1200);
    await page.click("Operating hours", { text: true });
    await sleep(500);
    await shot("settings-hours");
    await page.click("Save", { text: true });
    await sleep(1000);
    await page.click("Order settings", { text: true });
    await sleep(500);
    await shot("settings-orders");
    await page.click("Danger zone", { text: true });
    await sleep(500);
    await shot("settings-danger");
    const api = new Client("ui-seller", { "x-forwarded-for": "10.3.3.3" });
    await api.post("/api/auth/login", { emailOrPhone: email, password: "Secret123" });
    const settings = (await api.get("/api/settings")).data;
    check("settings saved from UI (description)", settings?.profile?.description === "Fresh cakes to order", settings?.profile);
    check("logo uploaded from UI", Boolean(settings?.profile?.logoUrl), settings?.profile);

    // Logout from the header menu
    await page.goto(`${BASE}/dashboard`);
    await page.click("button[aria-label='Account menu']");
    await sleep(400);
    await shot("user-menu");
    await page.click("Sign out", { text: true });
    await page.waitFor("location.pathname.startsWith('/auth/login')", { label: "login after logout" });
    check("logout lands on login", true);

    // Login by OTP
    await page.settle();
    await shot("login");
    await page.type("Phone number", phoneLocal, { label: true });
    await page.click("button[type=submit]");
    await waitText("6-digit code");
    const code2 = await otpCode(page, phoneE164);
    await page.type("6-digit code", code2, { label: true });
    await page.click("button[type=submit]");
    await page.waitFor("location.pathname === '/dashboard'", { label: "dashboard after OTP login" });
    check("OTP login works from the UI", true);
    await page.eval("fetch('/api/auth/logout', { method: 'POST' })");
    // Login by email + password
    await page.goto(`${BASE}/auth/login`);
    await page.click("Email & password", { text: true });
    await page.type("Email or phone", email, { label: true });
    await page.type("input[type=password]", "Secret123");
    await page.click("button[type=submit]");
    await page.waitFor("location.pathname === '/dashboard'", { label: "dashboard after password login" });
    check("email/password login works from the UI", true);
    await page.eval("fetch('/api/auth/logout', { method: 'POST' })");
  }

  // -------------------------------------------------------------------------
  if (!only || only === "catalog") {
    section("UI: catalog modals");
    await page.login(BASE, "demo@karobar.shop", "Demo1234", "/dashboard/products");
    await page.click("Add product", { text: true });
    await sleep(600);
    await shot("product-new", { fullPage: false });
    await page.type("Product name", "UI Test Kurti", { label: true });
    await page.type("Price", "1800", { label: true });
    await page.press("Escape");
    await sleep(400);
    await page.click("Embroidered Lawn Suit 3pc", { text: true });
    await sleep(800);
    await shot("product-edit", { fullPage: false });
    await page.press("Escape");
    await sleep(300);
    for (const [label, name] of [["Categories", "categories"], ["Import", "import"]]) {
      try {
        await page.click(label, { text: true });
        await sleep(700);
        await shot(`product-${name}`, { fullPage: false });
        await page.press("Escape");
        await sleep(300);
      } catch (e) {
        console.log(`   could not open ${label}: ${e.message}`);
      }
    }
    // Stock: from the edit sheet (phones have no row actions).
    await page.click("Embroidered Lawn Suit 3pc", { text: true });
    await sleep(800);
    await page.click("Update", { text: true, within: "[role=dialog]" });
    await sleep(700);
    await shot("product-stock", { fullPage: false });
    await page.press("Escape");
    await sleep(300);
    await page.press("Escape");
    await sleep(300);
  }

  // -------------------------------------------------------------------------
  if (!only || only === "order") {
    section("UI: new order with the real product picker, then the status machine");
    const api = new Client("ui-demo", { "x-forwarded-for": "10.4.4.4" });
    await api.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" });
    const productsList = (await api.get("/api/products?limit=50")).data.items;
    const suit = productsList.find((p) => p.name === "Embroidered Lawn Suit 3pc");
    const jhumkay = productsList.find((p) => p.name === "Kundan Jhumkay");

    await page.login(BASE, "demo@karobar.shop", "Demo1234", "/dashboard/orders/new");
    await page.type("Phone number", "0300 5554443", { label: true });
    await sleep(1200);
    await page.type("Customer name", "Kiran Malik", { label: true });
    await page.click("Continue", { text: true });
    await page.waitFor("!!document.querySelector(\"input[aria-label='Search products']\")", { label: "product search" });
    await page.type("input[aria-label='Search products']", "Embroidered");
    await sleep(1500);
    await shot("order-new-products");
    await page.click("Embroidered Lawn Suit 3pc", { text: true });
    await sleep(600);
    await shot("order-variant-sheet", { fullPage: false });
    await page.click("M", { text: true, exact: true, within: "[role=dialog]" });
    await page.click("Add 1", { text: true, within: "[role=dialog]" });
    await sleep(500);
    await page.type("input[aria-label='Search products']", "Kundan");
    await sleep(1500);
    await page.click("Kundan Jhumkay", { text: true });
    await sleep(500);
    const cart = await page.text();
    check("variant line priced 3,999 (sale price)", cart.includes("3,999"), cart.slice(0, 300));
    await shot("order-new-cart");
    await page.click("Continue", { text: true });
    await waitText("House / flat");
    await page.type("Address", "Flat 3, Askari 11", { label: true });
    await page.type("City", "Lahore", { label: true });
    await page.click("Continue", { text: true });
    await waitText("Payment method");
    await shot("order-new-payment");
    await page.click("Continue", { text: true });
    await waitText("Internal note");
    // Someone sells the last jhumkay meanwhile → the line must show the stock error.
    await api.post(`/api/products/${jhumkay.id}/stock`, { mode: "set", quantity: 0 });
    await page.click("Create order", { text: true });
    await sleep(1500);
    await shot("order-new-out-of-stock");
    const errText = await page.text();
    check("out-of-stock error shown for the line", /out of stock/i.test(errText), errText.slice(0, 500));
    await api.post(`/api/products/${jhumkay.id}/stock`, { mode: "set", quantity: 20 });
    // The wizard went back to the Products step; walk forward again and create.
    for (let i = 0; i < 4 && !(await page.eval("[...document.querySelectorAll('button')].some(b => b.innerText.trim() === 'Create order')")); i++) {
      await page.click("Continue", { text: true });
      await sleep(600);
    }
    await page.click("Create order", { text: true });
    await page.waitFor("/^\\/dashboard\\/orders\\/[0-9a-f]{24}$/.test(location.pathname)", { label: "order detail after create" }).catch(() => {});
    await page.settle();
    const orderPath = await page.url();
    check("order created from the UI → detail page", /\/dashboard\/orders\/[0-9a-f]{24}/.test(orderPath), orderPath);
    await shot("order-created");
    void suit;

    for (const [button, status] of [["Confirm order", "Confirmed"], ["Mark processing", "Processing"], ["Mark shipped", "Shipped"]]) {
      await page.click(button, { text: true });
      await sleep(500);
      if (await page.eval("!!document.querySelector('[role=dialog], [role=alertdialog]')")) {
        await shot(`order-confirm-${status.toLowerCase()}`, { fullPage: false });
        await page.click(button, { text: true, within: "[role=dialog], [role=alertdialog]" });
      }
      await sleep(1500);
      check(`order moves to ${status}`, (await page.text()).includes(status));
    }
    check("edit hidden/locked after pickup", !(await page.eval("[...document.querySelectorAll('button')].some(b => b.innerText.trim() === 'Edit' && !b.disabled)")));
    await page.click("Cancel order", { text: true });
    await sleep(600);
    await shot("order-cancel-rto", { fullPage: false });
    check("RTO warning shown when cancelling after pickup", /return charges|RTO|parcel/i.test(await page.text()));
    await page.press("Escape");
    await sleep(300);
    await page.type("textarea", "Rider called, customer will pick up");
    await page.click("Add note", { text: true });
    await sleep(1200);
    check("note added", (await page.text()).includes("Rider called"));
    await shot("order-shipped-detail");

    // A pending order: edit modal and cancel dialog.
    const pending = (await api.get("/api/orders?status=pending")).data.items[0];
    await page.goto(`${BASE}/dashboard/orders/${pending.id}`);
    await page.click("Edit", { text: true, exact: true });
    await sleep(700);
    await shot("order-edit-modal", { fullPage: false });
    await page.press("Escape");
    await sleep(300);
    await page.click("Cancel order", { text: true });
    await sleep(600);
    await shot("order-cancel-dialog", { fullPage: false });
    await page.press("Escape");

    section("UI: customers");
    await page.goto(`${BASE}/dashboard/customers`);
    await page.click("Add customer", { text: true });
    await sleep(600);
    await shot("customer-add-modal", { fullPage: false });
    await page.press("Escape");
    const kiran = (await api.get("/api/customers?search=Kiran")).data.items[0];
    await page.goto(`${BASE}/dashboard/customers/${kiran.id}`);
    await page.click("Block", { text: true, exact: true });
    await sleep(600);
    await shot("customer-block-dialog", { fullPage: false });
    await page.press("Escape");
  }

  if (!only || only === "admin") {
    section("UI: admin impersonation banner");
    const api = new Client("ui-demo2", { "x-forwarded-for": "10.4.4.5" });
    await api.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" });
    const demoId = (await api.get("/api/me")).data.user.id;
    await page.goto(`${BASE}/`, { settle: false });
    await page.eval("fetch('/api/auth/logout', { method: 'POST' })");
    await page.login(BASE, "admin@karobar.shop", "Demo1234", "/admin");
    check("admin lands on /admin", (await page.url()).startsWith("/admin"), await page.url());
    await shot("admin-home");
    const status = await page.eval(`fetch('/api/admin/impersonate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sellerId: ${JSON.stringify(demoId)} }) }).then(r => r.status)`);
    check("impersonate from the browser", status === 200, status);
    for (const [w, h] of [[390, 844], [1440, 900]]) {
      await page.setViewport(w, h);
      await page.goto(`${BASE}/dashboard/orders`);
      check(`impersonation banner visible at ${w}px`, /viewing as/i.test(await page.text()));
      await shot("impersonating", { fullPage: false });
    }
    await page.setViewport(390, 844);
    await page.click("Return to admin", { text: true });
    await page.waitFor("location.pathname.startsWith('/admin')", { label: "back to admin" });
    check("return to admin without logging in again", true);
  }
} catch (error) {
  check(`flow crashed: ${error.message}`, false);
  try {
    await shot("crash");
    console.log((await page.text()).slice(0, 600));
  } catch {
    /* ignore */
  }
} finally {
  await browser.close();
}
process.exit(summary() ? 1 : 0);
