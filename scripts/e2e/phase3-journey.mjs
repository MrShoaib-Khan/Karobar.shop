#!/usr/bin/env node
/**
 * End-to-end HTTP walk-through of Phase 3 — Shipping × Payments × Returns/Refunds/Risk — against a
 * running dev server on an in-memory DB, with the test courier and the mock gateways:
 *
 *   TMPDIR=~/.cache/karobar-tmp/p3v PORT=3310 scripts/e2e/restart-dev.sh
 *   BASE_URL=http://localhost:3310 node scripts/e2e/seed-demo-data.mjs
 *   BASE_URL=http://localhost:3310 node scripts/e2e/phase3-journey.mjs
 *
 * Against a production build (NEXT_MODE=start ENABLE_MOCK_COURIER_ACTIONS=1 restart-dev.sh) pass
 * SERVER_LOG=$TMPDIR/karobar-dev.log so the OTP codes can be read from the console SMS log.
 *
 * Every step checks the three modules together: the order's status and money, stock, the ledger
 * (cod expected / received, charges, refunds, net payable), notifications and the customer's risk.
 * Never point this at a real database.
 */
import { readFileSync } from "node:fs";

import { BASE, Client, check, leakedKeys, pngFile, section, summary } from "./lib.mjs";

/** OTP code: devCode on a dev server, else the console SMS line in SERVER_LOG (production build). */
function codeFor(res, phoneE164) {
  if (res?.devCode) return res.devCode;
  const log = process.env.SERVER_LOG ? readFileSync(process.env.SERVER_LOG, "utf8") : "";
  return log.split("\n").filter((l) => l.includes(`[sms:console] to ${phoneE164}`)).at(-1)?.match(/\b(\d{6})\b/)?.[1];
}
const e164 = (local) => `+92${local.replace(/\D/g, "").slice(1)}`;

const rnd = () => String(Math.floor(1_000_000 + Math.random() * 8_999_999));
const ip = () => `10.${30 + Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const today = () => new Date().toISOString().slice(0, 10);
const DAY = 86_400_000;

const must = (r, what) => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 400)}`);
  return r.data;
};

const seller = new Client("seller", { "x-forwarded-for": ip() });
must(await seller.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" }), "login demo");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function product(name, price, stockQuantity, weightGrams) {
  return must(await seller.post("/api/products", { name: `${name} ${rnd()}`, price, stockQuantity, weightGrams }), `product ${name}`).product;
}
const stockOf = async (p) => must(await seller.get(`/api/products/${p.id}`), "product").product.stockQuantity;
const order = (id) => seller.get(`/api/orders/${id}`).then((r) => must(r, "order"));
const summaryNow = () => seller.get("/api/ledger/summary").then((r) => must(r, "ledger summary"));
const ledgerFor = async (orderNumber) => must(await seller.get(`/api/ledger?search=${orderNumber}&limit=50`), "ledger").items;
const notifications = async () => {
  const r = await seller.get("/api/notifications?limit=100");
  return r.status === 200 ? r.data?.items ?? r.data ?? [] : null;
};

async function newOrder(items, { paymentMethod = "cod", city = "Karachi", name = "Sana Malik", phone = `0300${rnd()}` } = {}) {
  const o = must(
    await seller.post("/api/orders", {
      customer: { name, phone },
      items: items.map(([p, quantity]) => ({ productId: p.id, quantity })),
      shippingAddress: { line1: "House 5, Street 2", area: "Clifton", city },
      paymentMethod,
      channel: "manual",
    }),
    "create order"
  );
  return o;
}

async function advance(shipmentId, ...steps) {
  let s;
  for (const to of steps) s = must(await seller.post(`/api/shipments/${shipmentId}/advance`, { to }), `advance ${to}`);
  return s;
}

/** Customer on the public tracking page: OTP → verified session (cookie scoped to this order). */
async function customerFor(token, phoneE164) {
  const c = new Client("customer", { "x-forwarded-for": ip() });
  const otp = must(await c.post(`/api/track/${token}/otp`), "track otp");
  const code = codeFor(otp, phoneE164);
  check("OTP code available (dev response or server log)", /^\d{6}$/.test(code ?? ""), otp);
  must(await c.post(`/api/track/${token}/verify`, { code }), "track verify");
  return c;
}

const INTERNAL = /courierCost|markup|breakdown|shippingCharge|returnCharge|sellerId|customerId|fuelSurcharge|providerRef|"_id"/i;

// ---------------------------------------------------------------------------
section("1. COD order → confirm → cheapest COD courier → label → pickup → delivered");
// ---------------------------------------------------------------------------
const suit = await product("Lawn suit", 3000, 10, 600);
const dupatta = await product("Dupatta", 1500, 10, 300);
let o1 = await newOrder([
  [suit, 2],
  [dupatta, 1],
]);
check("order total Rs 7,500, COD, unpaid", o1.total === 7500 && o1.paymentMethod === "cod" && o1.paymentStatus === "unpaid", o1);
check("stock reserved (8 / 9)", (await stockOf(suit)) === 8 && (await stockOf(dupatta)) === 9);
must(await seller.post(`/api/orders/${o1.id}/status`, { to: "confirmed" }), "confirm");

const ctx = must(await seller.get(`/api/shipping/orders/${o1.id}`), "order shipping").booking;
const cheapestCod = ctx.quotes.quotes.filter((q) => q.available && q.supportsCod).sort((a, b) => a.total - b.total)[0];
check("recommended = cheapest courier with COD", ctx.canBook && ctx.recommended === cheapestCod?.courier, { recommended: ctx.recommended, cheapestCod });
check("booking defaults: COD Rs 7,500, weight 1.5 kg", ctx.defaults.codAmount === 7500 && ctx.defaults.weightGrams === 1500, ctx.defaults);
check("seller quotes hide courier cost / markup", !INTERNAL.test(JSON.stringify(ctx.quotes).replace(/"shippingCharge"/g, "")), ctx.quotes.quotes[0]);

let ship1 = must(await seller.post("/api/shipping/book", { orderId: o1.id }), "book");
check("booked with the recommended courier", ship1.courier === ctx.recommended && ship1.trackingNumber, ship1);
o1 = await order(o1.id);
check("order processing with courier + tracking", o1.status === "processing" && o1.courier === ship1.courier && o1.trackingNumber === ship1.trackingNumber && o1.shipmentId === ship1.id, o1);
const label = must(await seller.get(`/api/shipments/${ship1.id}/label`), "label");
check("label data has the tracking number and COD amount", JSON.stringify(label).includes(ship1.trackingNumber) && JSON.stringify(label).includes("7500"), Object.keys(label));
const labelPage = await seller.req("GET", `/print/label/${ship1.id}`, { raw: true });
check("printable label page 200", labelPage.status === 200, labelPage.status);
const pickup = must(await seller.post("/api/shipping/pickup", { shipmentIds: [ship1.id] }), "pickup");
check("pickup requested", pickup.requested === 1, pickup);

const edit = await seller.patch(`/api/orders/${o1.id}`, { discount: 500 });
check("edit while booked → 409 COURIER_BOOKED", edit.status === 409 && edit.body?.code === "COURIER_BOOKED", edit.body);

await advance(ship1.id, "picked_up", "in_transit");
o1 = await order(o1.id);
check("courier pickup → order shipped, locked", o1.status === "shipped" && o1.editable === false, o1.status);
const rto = await seller.post(`/api/orders/${o1.id}/cancel`, {});
check("cancel in transit → 409 with plain return-charge warning", rto.status === 409 && rto.body?.code === "RTO_WARNING" && !/RTO/.test(rto.body?.message), rto.body);
ship1 = await advance(ship1.id, "out_for_delivery", "delivered");
o1 = await order(o1.id);
check("delivered → order delivered + paid (rider collected)", o1.status === "delivered" && o1.paymentStatus === "paid" && o1.amountPaid === 7500, { status: o1.status, paymentStatus: o1.paymentStatus, amountPaid: o1.amountPaid });

const cod = must(await seller.get("/api/ledger/cod"), "cod");
const codItem = cod.items.find((i) => i.orderNumber === o1.orderNumber);
const payout = { tcs: 10, leopards: 10, mnp: 15, postex: 5, trax: 7 }[ship1.courier];
check("cod_expected Rs 7,500 pending", codItem?.amount === 7500 && codItem.outstanding === 7500, codItem);
check(`COD due = delivered + ${payout} days (${ship1.courier})`, codItem && Math.round((Date.parse(codItem.dueAt) - Date.parse(ship1.deliveredAt)) / DAY) === payout, { dueAt: codItem?.dueAt, deliveredAt: ship1.deliveredAt });
let pays = must(await seller.get(`/api/payments/orders/${o1.id}`), "order payments");
check("payment panel: courier owes the cash", pays.courierCash?.outstanding === 7500 && pays.courierCash.dueAt, pays.courierCash);

// ---------------------------------------------------------------------------
section("2. Courier statement CSV → COD received → net payable");
// ---------------------------------------------------------------------------
const before = await summaryNow();
const csv = `Consignment No,Customer,COD Amount\n${ship1.trackingNumber},Sana,"Rs 7,500"\n`;
const preview = must(await seller.post("/api/ledger/remittances/preview", { courier: ship1.courier, remittedAt: today(), csv }), "remittance preview");
check("preview matches the parcel", preview.totals.matched >= 1 && preview.lines.some((l) => l.orderNumber === o1.orderNumber && l.result === "matched"), preview.totals);
const remit = must(await seller.post("/api/ledger/remittances", { courier: ship1.courier, remittedAt: today(), reference: `STMT-${rnd()}`, csv }), "record remittance");
check("remittance recorded", remit.totals.received >= 7500, remit.totals);
const after = await summaryNow();
check("net payable +7,500 after remittance", after.netPayable - before.netPayable === 7500 && after.codReceived - before.codReceived === 7500, { before: before.netPayable, after: after.netPayable });
o1 = await order(o1.id);
check("order still paid (not paid twice)", o1.paymentStatus === "paid" && o1.amountPaid === 7500, o1.amountPaid);
pays = must(await seller.get(`/api/payments/orders/${o1.id}`), "order payments");
check("payment panel: courier paid out", pays.courierCash?.outstanding === 0, pays.courierCash);

// ---------------------------------------------------------------------------
section("3. Customer: tracking page, OTP, return 1 of 2 suits with a photo");
// ---------------------------------------------------------------------------
const token1 = must(await seller.get(`/api/returns/order/${o1.id}`), "order returns").trackUrl.split("/").pop();
const anon = new Client("anon", { "x-forwarded-for": ip() });
const view = must(await anon.get(`/api/track/${token1}`), "track view");
check("tracking: courier name + updates in plain words", view.courier?.name && view.courier.events?.[0]?.text === "Delivered" && view.courier.events.length >= 5, view.courier);
check("tracking: no internal fields / keys", !INTERNAL.test(JSON.stringify(view)) && leakedKeys(view).length === 0, leakedKeys(view));
check("tracking: no pay link on a paid COD order", view.payment === null, view.payment);
const anonReturn = await anon.post(`/api/track/${token1}/returns`, { items: [{ orderItemId: o1.items[0].id, quantity: 1 }], reason: "damaged", resolution: "refund" });
check("return without OTP → 401", anonReturn.status === 401, anonReturn.status);

const customer = await customerFor(token1, o1.customer.phone);
const form = new FormData();
form.append("data", JSON.stringify({ items: [{ orderItemId: o1.items[0].id, quantity: 1 }], reason: "damaged", description: "Stitching torn on the sleeve", resolution: "refund", refundAccount: { method: "jazzcash", accountTitle: "Sana Malik", accountNumber: "03001234567" } }));
form.append("photos", pngFile("torn.png"));
const req1 = must(await customer.upload(`/api/track/${token1}/returns`, form), "return request");
check("return requested (1 suit)", req1.status === "requested" && req1.items[0].quantity === 1, req1);
const notes = await notifications();
if (notes) check("seller notified: return requested, deep link", notes.some((n) => n.type === "return_requested" && n.link === `/dashboard/returns/${req1.id}`), notes.slice(0, 3));
else console.log("  (no notifications API yet — checked in Vitest)");

// ---------------------------------------------------------------------------
section("4. Seller approves, item received, restock once, JazzCash refund");
// ---------------------------------------------------------------------------
const approved = must(await seller.post(`/api/returns/${req1.id}/approve`, { resolution: "refund", requiresReturn: true, items: [{ orderItemId: o1.items[0].id, quantity: 1 }] }), "approve");
check("approved Rs 3,000, item to come back", approved.status === "approved" && approved.approvedAmount === 3000, { status: approved.status, amount: approved.approvedAmount });
const received = must(await seller.post(`/api/returns/${req1.id}/receive`, { action: "restock" }), "receive");
check("received → refund pending Rs 3,000 to JazzCash", received.refunds?.[0]?.amount === 3000 && received.refunds[0].status === "pending" && received.refunds[0].method === "jazzcash", received.refunds);
check("restocked exactly one suit (9 / 9)", (await stockOf(suit)) === 9 && (await stockOf(dupatta)) === 9);
const done = must(await seller.post(`/api/refunds/${received.refunds[0].id}/complete`, { reference: `JC-${rnd()}` }), "complete refund");
check("refund completed", done.status === "completed", done);
o1 = await order(o1.id);
check("order partially refunded (paid 7,500, refunded 3,000)", o1.paymentStatus === "partially_refunded" && o1.amountRefunded === 3000 && o1.amountPaid === 7500, o1);
const after2 = await summaryNow();
check("net payable −3,000 after the refund", after.netPayable - after2.netPayable === 3000 && after2.refunds - after.refunds === 3000, { before: after.netPayable, after: after2.netPayable });
const risk1 = must(await seller.get(`/api/risk/customers/${o1.customer.id}`), "risk");
check("customer risk counts the return", risk1.reasons.some((r) => r.code === "returns"), risk1.reasons);
const reqDone = must(await seller.get(`/api/returns/${req1.id}`), "return detail");
check("return request completed", reqDone.status === "completed", reqDone.status);
const view2 = must(await anon.get(`/api/track/${token1}`), "track view 2");
check("customer sees the request done", view2.requests?.[0]?.status === "completed", view2.requests?.[0]);

// ---------------------------------------------------------------------------
section("5. Failed delivery → re-attempt → delivered");
// ---------------------------------------------------------------------------
let o2 = await newOrder([[suit, 1]], { city: "Lahore" });
must(await seller.post(`/api/orders/${o2.id}/status`, { to: "confirmed" }), "confirm o2");
const ship2 = must(await seller.post("/api/shipping/book", { orderId: o2.id, courier: "leopards" }), "book o2");
let s2 = await advance(ship2.id, "picked_up", "out_for_delivery", "ready_for_return");
o2 = await order(o2.id);
check("refused → order return started, decision needed", o2.status === "return_initiated" && s2.needsDecision, { status: o2.status, needsDecision: s2.needsDecision });
let notes2 = await notifications();
if (notes2) check("seller notified: failed delivery, deep link", notes2.some((n) => n.type === "courier_return" && n.link === `/dashboard/orders/${o2.id}`), notes2.slice(0, 3));
let risk2 = must(await seller.get(`/api/risk/customers/${o2.customer.id}`), "risk o2");
check("risk up on the courier's refusal", risk2.reasons.some((r) => r.code === "refused"), risk2.reasons);
s2 = must(await seller.post(`/api/shipments/${ship2.id}/reattempt`, {}), "reattempt");
await advance(ship2.id, "out_for_delivery", "delivered");
o2 = await order(o2.id);
check("re-attempt → delivered, paid", o2.status === "delivered" && o2.paymentStatus === "paid", { status: o2.status, paymentStatus: o2.paymentStatus });
risk2 = must(await seller.get(`/api/risk/customers/${o2.customer.id}`), "risk o2 after");
check("delivered after re-attempt → not a refusal", !risk2.reasons.some((r) => r.code === "refused"), risk2.reasons);

// ---------------------------------------------------------------------------
section("6. Failed delivery → accept return → returned (restock once, return charge)");
// ---------------------------------------------------------------------------
const stockBefore = await stockOf(dupatta);
let o3 = await newOrder([[dupatta, 2]], { city: "Multan" });
must(await seller.post(`/api/orders/${o3.id}/status`, { to: "confirmed" }), "confirm o3");
const ship3 = must(await seller.post("/api/shipping/book", { orderId: o3.id, courier: "leopards" }), "book o3");
await advance(ship3.id, "picked_up", "out_for_delivery", "ready_for_return");
must(await seller.post(`/api/shipments/${ship3.id}/accept-return`, {}), "accept return");
const s3 = await advance(ship3.id, "returning", "returned");
o3 = await order(o3.id);
check("returned, nothing paid", o3.status === "returned" && o3.paymentStatus === "unpaid" && o3.amountPaid === 0, o3);
check("stock back exactly once", (await stockOf(dupatta)) === stockBefore, { before: stockBefore, now: await stockOf(dupatta) });
const again = await seller.post(`/api/orders/${o3.id}/status`, { to: "returned" });
check("second 'Parcel received back' refused", again.status === 409, again.status);
check("still restocked once", (await stockOf(dupatta)) === stockBefore);
const l3 = await ledgerFor(o3.orderNumber);
const charge3 = l3.find((e) => e.type === "shipping_charge");
const ret3 = l3.find((e) => e.type === "return_charge");
check("Leopards return charge = 50% of shipping", ret3 && charge3 && ret3.amount === Math.round(charge3.amount / 2) && s3.returnCharge === ret3.amount, { charge: charge3?.amount, ret: ret3?.amount });
check("no COD expected for a refused parcel", !l3.some((e) => e.type === "cod_expected"), l3.map((e) => e.type));
const refundRefused = await seller.post("/api/refunds", { orderId: o3.id, amount: 100, method: "jazzcash", reason: "Goodwill" });
check("refund on a refused COD order → 409 nothing paid", refundRefused.status === 409, refundRefused.body);
const risk3 = must(await seller.get(`/api/risk/customers/${o3.customer.id}`), "risk o3");
check("risk up: refused", risk3.reasons.some((r) => r.code === "refused") && risk3.score > 0, risk3);

// ---------------------------------------------------------------------------
section("7. Prepaid bank transfer via /pay → approve → cancel before pickup → refund");
// ---------------------------------------------------------------------------
const settings = must(await seller.get("/api/payments/settings"), "payment settings");
const bank = { enabled: true, bankName: "Meezan Bank", accountTitle: "Ayesha's Boutique", iban: "PK36SCBL0000001123456702", accountNumber: null };
let put = await seller.put("/api/payments/settings", { ...settings, bankTransfer: bank });
if (put.status === 405) put = await seller.patch("/api/payments/settings", { ...settings, bankTransfer: bank });
must(put, "enable bank transfer");
let o4 = await newOrder([[suit, 1]], { paymentMethod: "bank_transfer", city: "Islamabad" });
must(await seller.post(`/api/orders/${o4.id}/status`, { to: "confirmed" }), "confirm o4");
const token4 = (await seller.get(`/api/returns/order/${o4.id}`)).data.trackUrl.split("/").pop();
const t4 = must(await anon.get(`/api/track/${token4}`), "track o4");
check("tracking shows Pay now → /pay/<token>", t4.payment?.due === o4.total && t4.payment.payUrl === `/pay/${token4}`, t4.payment);
const payPage = must(await anon.get(`/api/pay/${token4}`), "pay page");
check("pay page links back to tracking, nothing internal", payPage.trackUrl === `/track/${token4}` && !INTERNAL.test(JSON.stringify(payPage)) && leakedKeys(payPage).length === 0, payPage.trackUrl);
const proof = new FormData();
proof.append("method", "bank_transfer");
proof.append("amount", String(o4.total));
proof.append("reference", `IBFT-${rnd()}`);
proof.append("file", pngFile("proof.png"));
must(await anon.upload(`/api/pay/${token4}/proof`, proof), "upload proof");
const notes4 = await notifications();
if (notes4) check("seller notified: screenshot received", notes4.some((n) => n.type === "payment_proof" && n.data?.orderId === o4.id), notes4.slice(0, 3));
const queue = must(await seller.get("/api/payments?status=submitted"), "proofs");
const p4 = queue.items.find((p) => p.orderId === o4.id);
must(await seller.post(`/api/payments/${p4.id}/approve`, {}), "approve proof");
o4 = await order(o4.id);
check("approved → paid", o4.paymentStatus === "paid" && o4.amountPaid === o4.total, o4.paymentStatus);
const ship4 = must(await seller.post("/api/shipping/book", { orderId: o4.id }), "book o4");
check("prepaid parcel: rider collects nothing", ship4.codAmount === 0, ship4.codAmount);
const cancelled = must(await seller.post(`/api/orders/${o4.id}/cancel`, { reason: "Customer changed mind" }), "cancel o4");
check("cancelled, booking cancelled at once", cancelled.status === "cancelled" && cancelled.shipmentId === null && cancelled.courier === null, cancelled);
const s4 = must(await seller.get(`/api/shipments/${ship4.id}`), "shipment o4");
check("shipment cancelled", s4.status === "cancelled", s4.status);
const l4 = await ledgerFor(o4.orderNumber);
check("shipping charge cancelled in the ledger", l4.filter((e) => e.type === "shipping_charge").every((e) => e.status === "cancelled"), l4.map((e) => `${e.type}:${e.status}`));
const refunds4 = must(await seller.get(`/api/refunds?orderId=${o4.id}&status=all`), "refunds o4").items;
check("automatic full refund recorded (pending)", refunds4.length === 1 && refunds4[0].amount === o4.total && refunds4[0].status === "pending" && refunds4[0].source === "cancellation", refunds4);
const notes4b = await notifications();
if (notes4b) check("seller notified: refund due", notes4b.some((n) => n.type === "refund_due" && n.link === "/dashboard/returns?tab=refunds"), notes4b.slice(0, 3));
must(await seller.post(`/api/refunds/${refunds4[0].id}/complete`, { reference: `IBFT-BACK-${rnd()}` }), "complete refund o4");
o4 = await order(o4.id);
check("order refunded", o4.paymentStatus === "refunded" && o4.amountRefunded === o4.total, o4.paymentStatus);

// ---------------------------------------------------------------------------
section("8. Wrong-amount transfer → partially paid → cancel refunds what was paid");
// ---------------------------------------------------------------------------
let o5 = await newOrder([[suit, 2]], { paymentMethod: "bank_transfer", city: "Karachi" });
const token5 = (await seller.get(`/api/returns/order/${o5.id}`)).data.trackUrl.split("/").pop();
const proof5 = new FormData();
proof5.append("method", "bank_transfer");
proof5.append("amount", "4000");
proof5.append("file", pngFile("proof.png"));
must(await anon.upload(`/api/pay/${token5}/proof`, proof5), "upload short proof");
const p5 = must(await seller.get("/api/payments?status=submitted"), "proofs").items.find((p) => p.orderId === o5.id);
must(await seller.post(`/api/payments/${p5.id}/approve`, {}), "approve short proof");
o5 = await order(o5.id);
check("partially paid Rs 4,000 of 6,000", o5.paymentStatus === "partially_paid" && o5.amountPaid === 4000, o5);
const t5 = must(await anon.get(`/api/track/${token5}`), "track o5");
check("tracking asks for the remaining Rs 2,000", t5.payment?.due === 2000, t5.payment);
const c5 = must(await seller.post(`/api/returns/order/${o5.id}/cancel`, {}), "cancel o5");
check("cancel → refund of Rs 4,000 only", c5.refund?.amount === 4000, c5.refund);

// ---------------------------------------------------------------------------
section("9. Lost parcel → claim reimbursed → claim credit");
// ---------------------------------------------------------------------------
const o6 = await newOrder([[dupatta, 1]], { city: "Quetta" });
must(await seller.post(`/api/orders/${o6.id}/status`, { to: "confirmed" }), "confirm o6");
const ship6 = must(await seller.post("/api/shipping/book", { orderId: o6.id, courier: "leopards" }), "book o6");
await advance(ship6.id, "picked_up", "in_transit", "lost");
const claim = must(await seller.post("/api/returns/claims", { orderId: o6.id, type: "lost_in_transit", description: "Courier lost the parcel" }), "claim");
must(await seller.post(`/api/returns/claims/${claim.id}/file`, { courierReference: `CLM-${rnd()}` }), "file claim");
const beforeClaim = await summaryNow();
must(await seller.post(`/api/returns/claims/${claim.id}/resolve`, { outcome: "reimbursed", amount: 1500 }), "resolve claim");
const afterClaim = await summaryNow();
check("claim credit Rs 1,500 in the ledger", afterClaim.claims - beforeClaim.claims === 1500 && afterClaim.netPayable - beforeClaim.netPayable === 1500, { before: beforeClaim.claims, after: afterClaim.claims });

// ---------------------------------------------------------------------------
section("10. AI agent order (WhatsApp demo) → same money flow");
// ---------------------------------------------------------------------------
const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
must(await seller.put("/api/settings/hours", { operatingHours: Object.fromEntries(WEEK.map((d) => [d, { open: "00:00", close: "23:59", closed: false }])) }), "open hours");
must(await seller.patch("/api/agent/settings", { enabled: true, canCreateOrders: true, confirmBeforeOrder: true }), "agent settings");
must(await seller.post("/api/channels/whatsapp/connect", { mode: "demo" }), "connect whatsapp demo");
const lawn = must(await seller.get("/api/products?limit=50"), "products").items.find((p) => p.name === "Printed Lawn 2pc");
const from = `0300${rnd()}`;
const say = (text) => seller.post("/api/channels/whatsapp/simulate", { from, name: "Nadia Khan", kind: "text", text });
const first = await say("order karna hai");
if (first.status === 404) {
  console.log("  (skipped: the WhatsApp simulator only runs on a dev server)");
} else {
  must(first, "simulate order intent");
  must(await say("Product: Printed Lawn 2pc x1\nNaam: Nadia Khan\nAddress: House 3, Street 9, Gulberg III\nCity: Lahore"), "simulate order form");
  const sim = must(await say("haan"), "simulate confirm");
  const conv = must(await seller.get(`/api/conversations/${sim.conversationId}`), "conversation");
  const agentOrderId = conv.orders?.[0]?.id;
  check("agent booked an order", Boolean(agentOrderId) && Boolean(lawn), conv.orders);
  if (agentOrderId) {
    must(await seller.post(`/api/orders/${agentOrderId}/status`, { to: "confirmed" }), "confirm agent order");
    const sa = must(await seller.post("/api/shipping/book", { orderId: agentOrderId }), "book agent order");
    await advance(sa.id, "picked_up", "in_transit", "out_for_delivery", "delivered");
    const ao = await order(agentOrderId);
    check("agent order delivered + paid, COD expected", ao.status === "delivered" && ao.paymentStatus === "paid" && (await ledgerFor(ao.orderNumber)).some((e) => e.type === "cod_expected" && e.status === "pending"), ao.status);
  }
}

// ---------------------------------------------------------------------------
section("11. Seller isolation on Phase 3 routes");
// ---------------------------------------------------------------------------
const intruder = new Client("intruder", { "x-forwarded-for": ip() });
const phone = `0333${rnd()}`;
const otp = must(await intruder.post("/api/auth/otp/request", { phone, purpose: "signup" }), "intruder otp");
must(await intruder.post("/api/auth/otp/verify", { purpose: "signup", phone, code: codeFor(otp, e164(phone)), fullName: "Other Seller", businessName: "Other Shop", email: `other${rnd()}@example.com`, password: "Secret123" }), "intruder signup");
const probes = [
  ["GET", `/api/orders/${o1.id}`],
  ["GET", `/api/shipping/orders/${o1.id}`],
  ["GET", `/api/shipments/${ship1.id}`],
  ["GET", `/api/shipments/${ship1.id}/label`],
  ["POST", `/api/shipments/${ship2.id}/reattempt`],
  ["POST", `/api/shipments/${ship3.id}/accept-return`],
  ["POST", `/api/shipments/${ship1.id}/cancel`],
  ["GET", `/api/payments/orders/${o4.id}`],
  ["POST", `/api/payments/${p4.id}/approve`],
  ["GET", `/api/returns/${req1.id}`],
  ["POST", `/api/returns/${req1.id}/approve`],
  ["GET", `/api/returns/order/${o1.id}`],
  ["POST", `/api/returns/order/${o2.id}/cancel`],
  ["GET", `/api/refunds/${refunds4[0].id}`],
  ["POST", `/api/refunds/${refunds4[0].id}/complete`],
  ["GET", `/api/risk/customers/${o1.customer.id}`],
  ["GET", `/api/returns/claims/${claim.id}`],
];
for (const [method, path] of probes) {
  const r = await intruder.req(method, path, method === "POST" ? { body: { reference: "x-12345", resolution: "refund", requiresReturn: true } } : {});
  check(`${method} ${path.replace(/[0-9a-f]{24}/g, ":id")} → 404 for another seller`, r.status === 404, r.status);
}
const theirLedger = must(await intruder.get("/api/ledger?limit=100"), "intruder ledger");
check("another seller's ledger is empty", theirLedger.total === 0, theirLedger.total);
const theirCod = must(await intruder.get("/api/ledger/cod"), "intruder cod");
check("another seller sees no COD", theirCod.totals.parcels === 0, theirCod.totals);

console.log(`\nBase: ${BASE}`);
process.exit(summary() ? 1 : 0);
