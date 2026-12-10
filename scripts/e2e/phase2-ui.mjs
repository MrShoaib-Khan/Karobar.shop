#!/usr/bin/env node
/**
 * Screenshots of the Phase 2 screens (inbox, channels, AI agent, dashboard assistant) at 390×844,
 * 360×800 and 1440×900, with the layout checks from ui-tour.mjs. Run after phase2-journey.mjs
 * (it leaves chats in every state) against a server on an in-memory DB:
 *
 *   BASE_URL=http://localhost:3210 node scripts/e2e/phase2-ui.mjs <outDir> [filter]
 *
 * Puts the demo seller's Instagram channel into an "error" state directly in the in-memory DB
 * (MONGODB_URI from $TMPDIR/karobar-dev.log) for the error screenshots.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { launchBrowser } from "./cdp.mjs";
import { BASE, Client } from "./lib.mjs";

const outDir = path.resolve(process.argv[2] || "screenshots-phase2");
const filter = process.argv[3] ? new RegExp(process.argv[3]) : null;
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const api = new Client("ui", { "x-forwarded-for": "10.8.8.8" });
await api.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" });
await api.post("/api/channels/whatsapp/connect", { mode: "demo" });
await api.patch("/api/agent/settings", { enabled: true });

// A fresh chat the AI is answering, with an order it booked.
const phone = `0312${Math.floor(1_000_000 + Math.random() * 8_999_999)}`;
for (const text of ["salam", "ye kitne ka hai Printed Lawn 2pc", "Product: Printed Lawn 2pc\nNaam: Sana Javed\nAddress: House 22, Street 3, Johar Town\nCity: Lahore", "haan"]) {
  await api.post("/api/channels/whatsapp/simulate", { from: phone, name: "Sana Javed", kind: "text", text });
}
const convs = (await api.get("/api/conversations?limit=50")).data.items;
const byName = (n) => convs.find((c) => c.customerName === n)?.id;
const aiChat = byName("Sana Javed");
const waitingChat = byName("Night Owl") ?? convs.find((c) => c.needsReply)?.id;
const handlingChat = byName("Flaky Net") ?? convs.find((c) => c.handoff && !c.needsReply)?.id;
const oldChat = byName("Old Chat");

// A seller with nothing yet (empty inbox).
const fresh = new Client("fresh", { "x-forwarded-for": "10.8.8.9" });
const freshPhone = `0346${Math.floor(1_000_000 + Math.random() * 8_999_999)}`;
const otp = await fresh.post("/api/auth/otp/request", { phone: freshPhone, purpose: "signup" });
await fresh.post("/api/auth/otp/verify", { purpose: "signup", phone: freshPhone, code: otp.data?.devCode, fullName: "Empty Shop", businessName: "Empty Shop", password: "Secret123" });

const SIZES = [
  ["390", 390, 844],
  ["360", 360, 800],
  ["1440", 1440, 900],
];

async function setInstagramError() {
  const uri = readFileSync(path.join(process.env.TMPDIR || "/tmp", "karobar-dev.log"), "utf8").match(/MONGODB_URI=(\S+)/)?.[1];
  if (!uri || !/127\.0\.0\.1|localhost/.test(uri)) throw new Error("in-memory MONGODB_URI not found");
  const { MongoClient, ObjectId } = await import("mongodb");
  const me = (await api.get("/api/me")).data.user.id;
  const db = new MongoClient(uri);
  await db.connect();
  await db
    .db()
    .collection("channels")
    .updateOne(
      { sellerId: new ObjectId(me), type: "instagram" },
      {
        $set: {
          provider: "meta",
          status: "error",
          externalAccountId: "17841400000000000",
          displayName: "@demo_shop",
          agentEnabled: true,
          connectedAt: new Date(),
          lastError: { message: "Instagram says the access token has expired. Update your details to reconnect.", code: "AUTH", at: new Date() },
        },
      },
      { upsert: true }
    );
  await db.close();
}

const report = [];
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ width: 390, height: 844 });

  async function shot(name, size, { full = true } = {}) {
    if (filter && !filter.test(name)) return;
    await page.settle();
    await sleep(300);
    await page.screenshot(path.join(outDir, `${name}-${size}.png`), { fullPage: full });
    const issues = await page.layoutIssues();
    report.push({ name, size, issues, errors: [...page.errors, ...page.console] });
    console.log(`${issues.length || page.errors.length || page.console.length ? "!!" : "ok"} ${name}-${size}${issues.length ? `\n    ${issues.join("\n    ")}` : ""}${page.errors.length + page.console.length ? `\n    ERR ${[...page.errors, ...page.console].join("\n    ERR ")}` : ""}`);
    page.errors = [];
    page.console = [];
  }

  // Empty inbox (new seller).
  await page.login(BASE, freshPhone, "Secret123", "/dashboard/inbox");
  for (const [size, w, h] of SIZES) {
    await page.setViewport(w, h);
    await page.goto(`${BASE}/dashboard/inbox`);
    await shot("inbox-empty", size);
    await page.goto(`${BASE}/dashboard/ai-agent`);
    await shot("ai-agent-new-seller", size);
  }
  await page.eval("fetch('/api/auth/logout', { method: 'POST' })");

  await page.login(BASE, "demo@karobar.shop");
  for (const [size, w, h] of SIZES) {
    await page.setViewport(w, h);
    await page.goto(`${BASE}/dashboard/inbox`);
    await shot("inbox-list", size);
    if (aiChat) {
      await page.goto(`${BASE}/dashboard/inbox?c=${aiChat}`);
      await shot("inbox-thread-ai", size);
    }
    if (waitingChat) {
      await page.goto(`${BASE}/dashboard/inbox?c=${waitingChat}`);
      await shot("inbox-thread-needs-reply", size);
    }
    if (handlingChat) {
      await page.goto(`${BASE}/dashboard/inbox?c=${handlingChat}`);
      await shot("inbox-thread-handling", size);
    }
    if (oldChat) {
      await page.goto(`${BASE}/dashboard/inbox?c=${oldChat}`);
      await shot("inbox-thread-24h", size);
    }
    await page.goto(`${BASE}/dashboard/channels`);
    await shot("channels", size);
    await page.goto(`${BASE}/dashboard/channels/whatsapp`);
    await shot("channel-whatsapp-connected", size);
    await page.goto(`${BASE}/dashboard/channels/instagram`);
    await shot("channel-instagram-connect", size);
    await page.goto(`${BASE}/dashboard/ai-agent`);
    await shot("ai-agent-settings", size);
    await page.goto(`${BASE}/dashboard/ai-agent?tab=test`);
    for (const text of ["salam", "Printed Lawn 2pc kitne ka hai?"]) {
      await page.type('input[placeholder="Type a message…"]', text);
      await page.click('button[aria-label="Send"]');
      await page.waitFor(`[...document.querySelectorAll("p, div")].some((e) => e.children.length === 0 && e.innerText.trim() === ${JSON.stringify(text)})`, { label: `bubble ${text}` });
      await sleep(300);
      await page.waitFor(`!document.querySelector('[aria-label="Agent is typing"]')`, { label: "agent reply" });
    }
    await shot("ai-agent-playground", size);
    await page.goto(`${BASE}/dashboard`);
    await page.type('input[placeholder="Ask anything about your store..."]', "Which products are low on stock?");
    await page.click('button[aria-label="Ask"]');
    await sleep(2500);
    await shot("dashboard-assistant", size);
  }

  // Error state (Instagram token expired).
  await setInstagramError();
  for (const [size, w, h] of SIZES) {
    await page.setViewport(w, h);
    await page.goto(`${BASE}/dashboard/channels`);
    await shot("channels-error", size);
    await page.goto(`${BASE}/dashboard/channels/instagram`);
    await shot("channel-instagram-error", size);
  }
} finally {
  await browser.close();
}
const bad = report.filter((r) => r.issues.length || r.errors.length);
console.log(`\n${report.length} screenshots in ${outDir}; ${bad.length} with issues`);
