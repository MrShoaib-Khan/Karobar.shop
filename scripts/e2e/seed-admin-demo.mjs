#!/usr/bin/env node
/**
 * Seeds the admin console with ~9 realistic sellers (dev-memory only): different plans, three months
 * of orders (some by the AI agent, some cancelled / returned), parcels with the platform markup,
 * charges, invites, issued invoices with payments and overdue ones, a suspended seller, a stuck
 * setup, a deletion request, a plan ending soon and a scheduled plan change.
 *
 *   MONGODB_URI=<in-memory uri printed by dev-memory> BASE_URL=http://localhost:3142 node scripts/e2e/seed-admin-demo.mjs
 *
 * Refuses to run against anything but a local database.
 */
import { randomBytes } from "node:crypto";

import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import { Client } from "./lib.mjs";

const uri = process.env.MONGODB_URI;
if (!uri || !/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) {
  console.error("Set MONGODB_URI to the local in-memory database printed by `npm run dev:memory`.");
  process.exit(1);
}

const DAY = 86_400_000;
const PK = 5 * 3600_000;
const now = new Date();
const pkNow = new Date(now.getTime() + PK);
/** Start of a Pakistan month, `offset` months from this one. */
const monthStart = (offset) => new Date(Date.UTC(pkNow.getUTCFullYear(), pkNow.getUTCMonth() + offset, 1) - PK);
const key = (offset) => {
  const d = new Date(Date.UTC(pkNow.getUTCFullYear(), pkNow.getUTCMonth() + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
let rand = 42;
const rnd = () => ((rand = (rand * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));

const conn = await mongoose.createConnection(uri).asPromise();
const db = conn.db;
const users = db.collection("users");
const password = await bcrypt.hash("Demo1234", 10);
const hours = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { open: "10:00", close: "21:00", closed: d === "sun" }]));

const SELLERS = [
  { email: "demo@karobar.shop", existing: true, city: "Lahore", plan: { commissionPercent: 2.5, monthlyFee: 2000, aiFeePerOrder: 5, shippingMarkupPercent: 10, freeOrdersPerMonth: 50 }, orders: [70, 85, 34] },
  { businessName: "Noor Jewellers", fullName: "Noor Fatima", phone: "+923214567001", email: "noor@noorjewellers.pk", city: "Lahore", category: "jewellery", plan: { commissionPercent: 2, monthlyFee: 1500, aiFeePerOrder: 5, shippingMarkupPercent: 8, freeOrdersPerMonth: 30 }, orders: [40, 52, 20] },
  { businessName: "Rang Textiles", fullName: "Imran Qureshi", phone: "+923004567002", email: "imran@rangtextiles.pk", city: "Faisalabad", category: "clothing", plan: { commissionPercent: 3, monthlyFee: 3000, aiFeePerOrder: 8, shippingMarkupPercent: 12, freeOrdersPerMonth: 0 }, orders: [30, 26, 9] },
  { businessName: "Zara Crafts", fullName: "Zara Ahmed", phone: "+923334567003", email: "zara.crafts@gmail.com", city: "Karachi", category: "home_decor", plan: null, orders: [18, 22, 11] },
  { businessName: "Sweet Tooth Bakery", fullName: "Saad Malik", phone: "+923454567004", email: "orders@sweettooth.pk", city: "Karachi", category: "food_bakery", plan: { commissionPercent: 2, monthlyFee: 2500, aiFeePerOrder: 5, shippingMarkupPercent: 5, freeOrdersPerMonth: 20 }, validUntil: new Date(now.getTime() + 9 * DAY), orders: [25, 31, 14] },
  { businessName: "Bilal Shoes", fullName: "Bilal Hussain", phone: "+923124567005", email: null, city: "Multan", category: "shoes", plan: { commissionPercent: 1.5, monthlyFee: 0, aiFeePerOrder: 10, shippingMarkupPercent: 10, freeOrdersPerMonth: 0 }, orders: [15, 12, 2], suspend: true },
  { businessName: "Hina Beauty", fullName: "Hina Shah", phone: "+923314567006", email: "hina.beauty@gmail.com", city: "Islamabad", category: "beauty", plan: null, orders: [0, 0, 0], stuck: true },
  { businessName: "Mehndi House", fullName: "Rabia Anwar", phone: "+923024567007", email: "rabia@mehndihouse.pk", city: "Hyderabad", category: "beauty", plan: null, orders: [6, 4, 0], deletion: true },
  { businessName: "Peshawar Dry Fruits", fullName: "Tariq Khan", phone: "+923154567008", email: null, city: "Peshawar", category: "food_bakery", plan: null, orders: [0, 0, 6], newThisMonth: true },
];

const CUSTOMERS = ["Sana Malik", "Hira Aslam", "Kamran Akmal", "Ayesha Noor", "Faraz Ali", "Uzma Khalid", "Adeel Raza", "Saba Javed"];
const PRODUCTS = ["Lawn suit", "Embroidered kurta", "Gold-plated jhumkay", "Leather khussa", "Chocolate fudge cake", "Rose gold bangles", "Cotton dupatta", "Handmade cushion"];
const COURIERS = ["leopards", "postex", "tcs", "mnp"];
const sellerIds = {};

for (const s of SELLERS) {
  let id;
  if (s.existing) {
    const u = await users.findOne({ email: s.email });
    if (!u) throw new Error("Run against dev-memory (demo seller missing)");
    id = u._id;
    s.businessName = u.businessName;
  } else {
    const created = s.newThisMonth ? new Date(now.getTime() - 4 * DAY) : s.stuck ? new Date(now.getTime() - 6 * DAY) : new Date(monthStart(-3).getTime() + between(1, 20) * DAY);
    const existing = await users.findOne({ phoneNumber: s.phone });
    if (existing) id = existing._id;
    else {
      const res = await users.insertOne({
        fullName: s.fullName,
        email: s.email ?? undefined,
        phoneNumber: s.phone,
        businessName: s.businessName,
        password,
        role: "seller",
        isVerified: true,
        phoneVerified: true,
        isActive: !s.deletion,
        businessProfile: { category: s.category, city: s.city, province: "", address: `Shop ${between(1, 80)}, Main Bazaar`, description: "", operatingHours: hours, timezone: "Asia/Karachi", logoFileId: null },
        onboarding: s.stuck ? { step: "product", completed: false, completedAt: null } : { step: "done", completed: true, completedAt: created },
        settings: { confirmSlaHours: 24, autoCancelUnconfirmed: true, codLimit: 50000, lowStockAlerts: true },
        inviteId: null,
        lastLoginAt: s.stuck ? created : new Date(now.getTime() - between(0, 6) * DAY),
        deletionRequestedAt: s.deletion ? new Date(now.getTime() - 2 * DAY) : null,
        deletionReason: s.deletion ? "Closing the shop after the wedding season" : null,
        suspendedAt: null,
        deletedAt: null,
        createdAt: created,
        updatedAt: created,
      });
      id = res.insertedId;
    }
  }
  sellerIds[s.businessName] = id;

  // Plan (version 1, from 3 months ago)
  if (s.plan && !(await db.collection("pricingplans").findOne({ sellerId: id }))) {
    await db.collection("pricingplans").insertOne({
      sellerId: id,
      planType: "custom",
      ...s.plan,
      notes: "Agreed on a call",
      isActive: true,
      agreedAt: monthStart(-3),
      validFrom: monthStart(-3),
      validUntil: s.validUntil ?? null,
      version: 1,
      scheduled: false,
      cancelledAt: null,
      changeNote: "First deal",
      createdAt: monthStart(-3),
      updatedAt: monthStart(-3),
    });
  }

  // A customer + orders over three months
  if (await db.collection("orders").findOne({ sellerId: id, orderNumber: /^KRB-7/ })) continue;
  const customerIds = [];
  for (const name of CUSTOMERS.slice(0, 5)) {
    const r = await db.collection("customers").insertOne({
      sellerId: id, name, phone: null, phoneHash: null, email: null, channelHandles: [], addresses: [], notes: "", tags: [], riskScore: 0, riskFlags: [], isBlocked: false,
      stats: { ordersCount: 0, deliveredCount: 0, cancelledCount: 0, returnedCount: 0, refusedCount: 0, totalSpent: 0, lastOrderAt: null },
      anonymizedAt: null, riskLevel: "low", riskReasons: [], fakeOrderIds: [], createdAt: monthStart(-3), updatedAt: monthStart(-3),
    });
    customerIds.push(r.insertedId);
  }
  let n = 7000;
  const orders = [];
  const shipments = [];
  for (const [offset, count] of [[-2, s.orders[0]], [-1, s.orders[1]], [0, s.orders[2]]]) {
    const start = monthStart(offset).getTime();
    const end = offset === 0 ? now.getTime() - DAY : monthStart(offset + 1).getTime();
    for (let i = 0; i < count; i++) {
      n++;
      const createdAt = new Date(start + rnd() * (end - start - 2 * DAY));
      const r = rnd();
      const status = offset === 0 && r > 0.7 ? pick(["confirmed", "shipped", "pending"]) : r < 0.07 ? "cancelled" : r < 0.13 ? "returned" : "delivered";
      const deliveredAt = status === "delivered" || status === "returned" ? new Date(createdAt.getTime() + between(2, 5) * DAY) : null;
      const total = between(12, 70) * 100;
      const agent = rnd() < 0.35;
      const customerId = pick(customerIds);
      const customerName = CUSTOMERS[customerIds.indexOf(customerId)];
      const _id = new mongoose.Types.ObjectId();
      const item = { _id: new mongoose.Types.ObjectId(), productId: new mongoose.Types.ObjectId(), name: pick(PRODUCTS), sku: null, imageFileId: null, variantSelection: [], unitPrice: total - 250, quantity: 1, lineTotal: total - 250, cancelledQuantity: 0, returnedQuantity: 0 };
      const by = agent ? { type: "agent", id: null, name: "Karobar AI" } : { type: "seller", id, name: s.fullName ?? "Seller" };
      const delivered = deliveredAt && deliveredAt < now;
      orders.push({
        _id, sellerId: id, orderNumber: `KRB-${n}`, customerId, customerSnapshot: { name: customerName, phone: null, email: null }, items: [item],
        subtotal: total - 250, shippingFee: 250, discount: 0, codFee: 0, total, currency: "PKR", channel: agent ? pick(["whatsapp", "instagram"]) : "manual", conversationId: null,
        paymentMethod: "cod", paymentStatus: status === "delivered" && delivered ? "paid" : "unpaid", amountPaid: status === "delivered" && delivered ? total : 0, amountRefunded: status === "delivered" && rnd() < 0.05 ? 500 : 0,
        status: status === "delivered" && !delivered ? "shipped" : status, statusHistory: [{ status: "pending", at: createdAt, by }], shippingAddress: { line1: "House 12, Street 4", city: pick(["Lahore", "Karachi", "Islamabad", "Multan"]) },
        notes: [], auditLog: [], stockReserved: false, shipmentId: null, courier: null, trackingNumber: null, confirmBy: null, confirmedAt: createdAt,
        deliveredAt: delivered ? deliveredAt : null, cancelledAt: status === "cancelled" ? createdAt : null, returnedAt: status === "returned" ? deliveredAt : null,
        disputed: false, publicToken: randomBytes(16).toString("hex"), createdBy: by, createdAt, updatedAt: createdAt,
      });
      if (status !== "cancelled" && status !== "pending") {
        const base = between(18, 30) * 10;
        const markup = Math.round((base * (s.plan?.shippingMarkupPercent ?? 0)) / 100);
        shipments.push({
          sellerId: id, orderId: _id, orderNumber: `KRB-${n}`, isActive: true, mode: "courier", courier: pick(COURIERS), provider: "mock", trackingNumber: `DEMO${id.toString().slice(-4)}${n}`, providerRef: null,
          status: status === "returned" ? "returned" : delivered ? "delivered" : "in_transit", courierStatus: null, courierStatusCode: null, mappedOrderStatus: null, trackingEvents: [], labelUrl: null, labelFileId: null,
          pickup: { scheduledFor: null, confirmedAt: null, address: null, reference: null }, destination: { line1: "House 12, Street 4", city: "Lahore" }, codAmount: total, declaredWeightGrams: 500, pieces: 1, fragile: false, contents: null,
          zone: "same_zone", chargeableWeightGrams: 500, isEstimatedRate: false, billedWeightGrams: null, dimensions: { lengthCm: 0, widthCm: 0, heightCm: 0 }, volumetricWeightGrams: 0,
          shippingCharge: base + markup, courierCost: base, fees: { base, cod: 0, fuel: 0, remote: 0, fragile: 0, gst: 0, markup }, weightAdjustment: 0, returnCharge: 0,
          reattempt: { requestedAt: null, method: null, note: null }, returnAcceptedAt: null, pickupRequestedAt: null, bookedAt: new Date(createdAt.getTime() + DAY / 2), pickedUpAt: null, deliveredAt: delivered ? deliveredAt : null, returnedAt: null, cancelledAt: null,
          attempts: 0, codRemittance: { status: "not_applicable", expectedAt: null, remittedAt: null, amount: null, reference: null }, lastSyncedAt: null, auditLog: [], createdAt, updatedAt: createdAt,
        });
      }
    }
  }
  if (orders.length) await db.collection("orders").insertMany(orders);
  if (shipments.length) await db.collection("shipments").insertMany(shipments);
  await db.collection("counters").updateOne({ sellerId: id, name: "order" }, { $max: { seq: n } }, { upsert: true });
}
await conn.close();
console.log(`Seeded ${SELLERS.length} sellers with orders and parcels.`);

// ---------------------------------------------------------------------------
// Admin actions through the API (real billing engine + activity log)
// ---------------------------------------------------------------------------
const admin = new Client("admin", { "x-forwarded-for": "10.42.0.1" });
const must = (r, what) => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.data;
};
must(await admin.post("/api/auth/login", { emailOrPhone: "admin@karobar.shop", password: "Demo1234" }), "admin login");
const sid = (name) => sellerIds[name].toString();
const ayesha = SELLERS[0].businessName;

const charge = (seller, description, amount, dueOffsetDays, frequency = "one_off") => {
  const d = new Date(now.getTime() + dueOffsetDays * DAY + PK).toISOString().slice(0, 10);
  return admin.post("/api/admin/charges", { sellerId: sid(seller), description, amount, dueDate: d, frequency });
};
must(await charge("Noor Jewellers", "Product photoshoot (40 items)", 3500, -20), "charge 1");
must(await charge(ayesha, "Dedicated WhatsApp support", 1000, -15, "monthly"), "charge 2");
must(await charge("Rang Textiles", "Store setup & catalog upload", 5000, -45), "charge 3");
const later = must(await charge("Sweet Tooth Bakery", "Festive banner design", 1200, 12), "charge 4");
const paidDirect = must(await charge("Zara Crafts", "Instagram shop setup", 2000, -5), "charge 5");
must(await admin.post(`/api/admin/charges/${paidDirect.id}/pay`, { method: "easypaisa", reference: "EP-55102", paidAt: new Date(now.getTime() - 3 * DAY + PK).toISOString().slice(0, 10) }), "pay charge");
void later;

// Invoices for the two finished months
for (const offset of [-2, -1]) {
  const r = must(await admin.post("/api/admin/billing", { periodKey: key(offset) }), `billing ${key(offset)}`);
  console.log(`Issued ${r.issued.length} invoices for ${key(offset)}`);
}
// Backdate them to the 1st of the following month and record payments.
const conn2 = await mongoose.createConnection(uri).asPromise();
const invoices = conn2.db.collection("invoices");
for (const offset of [-2, -1]) {
  const issuedAt = new Date(monthStart(offset + 1).getTime() + 6 * 3600_000);
  await invoices.updateMany({ periodKey: key(offset) }, { $set: { issuedAt, dueAt: new Date(issuedAt.getTime() + 7 * DAY), createdAt: issuedAt } });
}
const list = await invoices.find({}).toArray();
const inv = (name, offset) => list.find((i) => i.sellerId.equals(sellerIds[name]) && i.periodKey === key(offset));
const pay = async (name, offset, amount, method, reference, daysAfterIssue) => {
  const i = inv(name, offset);
  if (!i) return;
  const paidAt = new Date(i.issuedAt.getTime() + daysAfterIssue * DAY + PK).toISOString().slice(0, 10);
  must(await admin.post(`/api/admin/invoices/${i._id}/pay`, { amount: amount ?? i.total, method, reference, paidAt }), `pay ${name}`);
};
await pay(ayesha, -2, null, "jazzcash", "JC-883012", 3);
await pay("Noor Jewellers", -2, null, "bank_transfer", "MBL-77120", 5);
await pay("Sweet Tooth Bakery", -2, null, "easypaisa", "EP-44120", 2);
await pay(ayesha, -1, 3000, "jazzcash", "JC-901554", 4);
await pay("Noor Jewellers", -1, null, "payout_deduction", null, 6);
await conn2.close();

// Overdue invoices (cron does this daily)
const conn3 = await mongoose.createConnection(uri).asPromise();
await conn3.db.collection("invoices").updateMany({ status: { $in: ["issued", "partially_paid"] }, dueAt: { $lt: now } }, { $set: { status: "overdue" } });
await conn3.close();

// Plans: a scheduled change and an apply-now upgrade
must(await admin.put(`/api/admin/sellers/${sid("Sweet Tooth Bakery")}/plan`, { planType: "custom", commissionPercent: 2.5, monthlyFee: 3000, aiFeePerOrder: 5, shippingMarkupPercent: 8, freeOrdersPerMonth: 20, changeNote: "Renewed for 2027 — Rs 500 more, AI included" }), "schedule plan");
must(await admin.put(`/api/admin/sellers/${sid("Zara Crafts")}/plan`, { planType: "custom", commissionPercent: 1.5, monthlyFee: 1000, aiFeePerOrder: 0, shippingMarkupPercent: 5, freeOrdersPerMonth: 50, changeNote: "Beta over — small paid plan", applyNow: false }), "zara plan");

// Invites
const invite = (body) => admin.post("/api/admin/invites", { send: { sms: true, email: true }, ...body });
must(await invite({ businessName: "Lahore Leather Co.", fullName: "Usman Tariq", phone: "0300 7771234", message: "Great meeting at the expo!", plan: { planType: "custom", commissionPercent: 2, monthlyFee: 2000, aiFeePerOrder: 5, shippingMarkupPercent: 10, freeOrdersPerMonth: 50, notes: "Expo deal" }, agreedAt: new Date(now.getTime() + PK).toISOString().slice(0, 10) }), "invite 1");
must(await invite({ businessName: "Gul Ahmed Outlet DHA", fullName: "Maria Gul", email: "maria@guloutlet.pk", plan: { planType: "free", commissionPercent: 0, monthlyFee: 0, aiFeePerOrder: 0, shippingMarkupPercent: 0, freeOrdersPerMonth: 0 } }), "invite 2");
const revoked = must(await invite({ businessName: "Quetta Carpets", fullName: "Naseer Khan", phone: "0333 8812345", plan: { planType: "free", commissionPercent: 0, monthlyFee: 0, aiFeePerOrder: 0, shippingMarkupPercent: 0, freeOrdersPerMonth: 0 } }), "invite 3");
must(await admin.post(`/api/admin/invites/${revoked.invite.id}/revoke`, {}), "revoke");
must(await invite({ businessName: "Sialkot Sports", fullName: "Hamza Butt", phone: "0345 6612345", plan: { planType: "custom", commissionPercent: 3, monthlyFee: 0, aiFeePerOrder: 10, shippingMarkupPercent: 10, freeOrdersPerMonth: 0 } }), "invite 4");

// Notes, a message, a switch-in, a suspension
must(await admin.post(`/api/admin/sellers/${sid("Rang Textiles")}/notes`, { text: "Promised to clear the October bill after Friday. Call Imran on Monday." }), "note");
must(await admin.post(`/api/admin/sellers/${sid("Bilal Shoes")}/message`, { text: "Assalam o Alaikum Bilal bhai, your Karobar invoices are pending. Please clear them to keep your shop running.", sms: true }), "message");
must(await admin.post(`/api/admin/sellers/${sid("Bilal Shoes")}/suspend`, { reason: "Two months unpaid; no reply on WhatsApp" }), "suspend");
must(await admin.post("/api/admin/impersonate", { sellerId: sid(ayesha) }), "switch in");
must(await admin.post("/api/admin/impersonate/stop", {}), "switch out");
console.log("Admin demo data ready. Sign in as admin@karobar.shop / Demo1234 and open /admin.");
