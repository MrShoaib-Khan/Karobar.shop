#!/usr/bin/env node
/**
 * Realistic 90-day demo data for the analytics screens (dashboard home, Reports, bell):
 * ~12 products, ~25 customers, ~62 orders across channels / payment methods / statuses, parcels
 * on several couriers (delivered, returned, one failed delivery), COD remittances, AI chats that
 * booked orders, handoffs, return requests and notifications.
 *
 * Orders go through the real APIs (status machine, stock, shipping, ledger, notifications), then
 * the script moves their dates back over the last 90 days by writing to the in-memory database.
 * It refuses any MONGODB_URI that isn't on localhost — never point it at a shared database.
 *
 *   PORT=3141 node scripts/dev-memory.mjs          # prints MONGODB_URI=…
 *   BASE_URL=http://localhost:3141 MONGODB_URI=mongodb://127.0.0.1:…/karobar node scripts/e2e/seed-analytics-demo.mjs [email]
 */
import { deflateSync } from "node:zlib";

import { MongoClient, ObjectId } from "mongodb";

import { Client } from "./lib.mjs";

/** A soft two-tone 96×96 PNG "product photo" (no image dependencies). */
const TONES = [["#f4d9cc", "#e7b9a6"], ["#dbe9f6", "#b8d2ec"], ["#f6e7c1", "#ecd08a"], ["#dcefe2", "#b6dcc2"], ["#eadcf4", "#d2bbe8"], ["#f5dbe4", "#e9b6c8"], ["#e3e7ec", "#c7ced8"], ["#f3e3d3", "#dfc2a4"], ["#d8efee", "#ade0dd"], ["#f2e0ea", "#ddb7cb"]];
function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function photo(name, n) {
  const [a, b] = TONES[n % TONES.length].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const size = 96;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const inner = x > 24 && x < 72 && y > 18 && y < 80 && Math.abs(x - 48) < 30 - Math.abs(y - 49) / 3;
      const [r, g, bl] = inner ? b : a;
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = bl;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  return new File([png], name, { type: "image/png" });
}

const email = process.argv[2] || "demo@karobar.shop";
const uri = process.env.MONGODB_URI ?? "";
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) {
  console.error("Set MONGODB_URI to the in-memory database printed by dev-memory (localhost only).");
  process.exit(1);
}

const c = new Client("analytics-seed", { "x-forwarded-for": "10.9.9.41" });
const must = (r, what) => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.data;
};

// Deterministic pseudo-random numbers so every run looks the same.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const weighted = (pairs) => {
  const total = pairs.reduce((n, [, w]) => n + w, 0);
  let r = rand() * total;
  for (const [v, w] of pairs) if ((r -= w) < 0) return v;
  return pairs[0][0];
};

must(await c.post("/api/auth/login", { emailOrPhone: email, password: "Demo1234" }), "login");
for (const type of ["whatsapp", "instagram"]) await c.post(`/api/channels/${type}/connect`, { mode: "demo" });

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------
const cats = {};
const existing = must(await c.get("/api/categories"), "categories");
for (const cat of existing.categories ?? existing.items ?? []) cats[cat.name] = cat.id;
for (const name of ["Lawn suits", "Dupattas", "Shoes", "Jewellery"]) {
  if (!cats[name]) cats[name] = must(await c.post("/api/categories", { name }), `category ${name}`).category.id;
}
const PRODUCTS = [
  { name: "Embroidered Lawn Suit 3pc", price: 4500, salePrice: 3999, stockQuantity: 80, categoryId: cats["Lawn suits"], photo: 1 },
  { name: "Printed Lawn 2pc", price: 2800, stockQuantity: 90, categoryId: cats["Lawn suits"], photo: 2 },
  { name: "Chikankari Kurta", price: 3500, stockQuantity: 40, lowStockThreshold: 8, categoryId: cats["Lawn suits"], photo: 3 },
  { name: "Silk Dupatta Bottle Green", price: 1800, stockQuantity: 60, categoryId: cats["Dupattas"], photo: 4 },
  { name: "Chiffon Dupatta", price: 1200, stockQuantity: 30, lowStockThreshold: 6, categoryId: cats["Dupattas"], photo: 5 },
  { name: "Khussa Golden Tilla", price: 2200, stockQuantity: 45, categoryId: cats["Shoes"], photo: 6 },
  { name: "Peshawari Chappal", price: 3200, stockQuantity: 25, lowStockThreshold: 5, categoryId: cats["Shoes"], photo: 7 },
  { name: "Kundan Jhumkay", price: 950, stockQuantity: 120, categoryId: cats["Jewellery"], photo: 8 },
  { name: "Silver Bangles Set", price: 1500, stockQuantity: 60, categoryId: cats["Jewellery"], photo: 9 },
  { name: "Pearl Mala", price: 2600, stockQuantity: 20, lowStockThreshold: 4, categoryId: cats["Jewellery"] },
  { name: "Pashmina Shawl", price: 5200, salePrice: 4700, stockQuantity: 30, categoryId: cats["Dupattas"], photo: 10 },
  { name: "Clutch Bag", price: 2100, stockQuantity: 25, lowStockThreshold: 5 },
];
const products = [];
for (const { photo: photoNo, ...p } of PRODUCTS) {
  const product = must(await c.post("/api/products", p), `product ${p.name}`).product;
  if (photoNo) {
    const form = new FormData();
    form.append("files", photo(`p${photoNo}.png`, photoNo));
    await c.upload(`/api/products/${product.id}/images`, form);
  }
  products.push(product);
}
const popular = [0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 7, 7, 7, 8, 8, 9, 10, 11];

// ---------------------------------------------------------------------------
// Customers and orders
// ---------------------------------------------------------------------------
const PEOPLE = [
  ["Ayesha Siddiqui", "0300 3110001", "House 12, Block C, Gulberg III", "Lahore"],
  ["Bilal Ahmed", "0301 3110002", "Flat 4, Clifton Block 5", "Karachi"],
  ["Fatima Noor", "0321 3110003", "Street 7, F-10/2", "Islamabad"],
  ["Hamza Iqbal", "0333 3110004", "Peoples Colony No. 1", "Faisalabad"],
  ["Mehwish Raza", "0345 3110005", "House 88, Satellite Town", "Rawalpindi"],
  ["Usman Tariq", "0302 3110006", "Saddar Bazar, Shop 3", "Peshawar"],
  ["Sadia Khan", "0313 3110007", "Cantt, Lane 2", "Multan"],
  ["Zainab Shah", "0334 3110008", "Model Town Ext.", "Lahore"],
  ["Imran Qureshi", "0346 3110009", "Latifabad Unit 7", "Hyderabad"],
  ["Nida Farooq", "0311 3110010", "DHA Phase 6, Street 21", "Karachi"],
  ["Hira Aslam", "0300 3110011", "House 22, F-8/3", "Islamabad"],
  ["Kamran Akmal", "0301 3110012", "Gulshan-e-Iqbal Block 13", "Karachi"],
  ["Rabia Anwar", "0321 3110013", "Johar Town Block R", "Lahore"],
  ["Shahid Mehmood", "0333 3110014", "Committee Chowk", "Rawalpindi"],
  ["Mariam Butt", "0345 3110015", "Main Bazaar, Shop 4", "Sialkot"],
  ["Adeel Raza", "0302 3110016", "Gulgasht Colony", "Multan"],
  ["Saba Javed", "0313 3110017", "Qasimabad Phase 2", "Hyderabad"],
  ["Tariq Jamil", "0334 3110018", "University Town, Street 4", "Peshawar"],
  ["Faraz Ali", "0311 3110019", "Jinnah Road", "Quetta"],
  ["Uzma Khalid", "0312 3110020", "Model Colony, House 15", "Sialkot"],
  ["Noman Ijaz", "0314 3110021", "Bank Road, Saddar", "Abbottabad"],
  ["Sana Malik", "0315 3110022", "Wapda Town, Block K", "Lahore"],
  ["Ali Hassan", "0316 3110023", "North Nazimabad Block H", "Karachi"],
  ["Komal Rizvi", "0317 3110024", "G-11/3, Street 40", "Islamabad"],
];

const DAY = 24 * 3600 * 1000;
const NOW = Date.now();
const COURIERS = ["leopards", "tcs", "postex", "mnp", "trax"];

/** Older orders are spread thinner (the shop is growing). Returns days ago for order i of n. */
const daysAgoFor = (i, n) => Math.round(89 * Math.pow(1 - i / (n - 1), 1.35));

const N = 56;
const plans = [];
for (let i = 0; i < N; i++) {
  const ago = daysAgoFor(i, N);
  let status;
  if (ago <= 0) status = weighted([["pending", 3], ["confirmed", 1]]);
  else if (ago <= 1) status = weighted([["pending", 1], ["confirmed", 2], ["processing", 1]]);
  else if (ago <= 4) status = weighted([["shipped", 3], ["delivered", 1], ["processing", 1], ["failed", 0.6]]);
  else status = weighted([["delivered", 78], ["cancelled", 8], ["returned", 9], ["failed", 2]]);
  plans.push({
    ago,
    status,
    hour: 9 + Math.floor(rand() * 13),
    person: PEOPLE[i < 12 ? i : Math.floor(rand() * PEOPLE.length)],
    channel: weighted([["whatsapp", 46], ["instagram", 26], ["manual", 22], ["web", 6]]),
    payment: weighted([["cod", 70], ["bank_transfer", 12], ["jazzcash", 10], ["easypaisa", 8]]),
    items: Array.from({ length: rand() < 0.25 ? 2 : 1 }, () => ({ p: products[pick(popular)], qty: rand() < 0.2 ? 2 : 1 })),
    courier: weighted(COURIERS.map((k, j) => [k, [40, 25, 20, 10, 5][j]])),
  });
}

// Always show one failed delivery and one order being packed.
plans[N - 8].status = "failed";
plans[N - 3].status = "processing";

const lineFor = (p, quantity) => ({ productId: p.id, quantity, variantSelection: [] });
const created = []; // { orderId, plan }

for (const [i, plan] of plans.entries()) {
  const [name, phone, line1, city] = plan.person;
  const order = must(
    await c.post("/api/orders", {
      customer: { name, phone },
      items: plan.items.map((x) => lineFor(x.p, x.qty)),
      shippingAddress: { line1, city },
      shippingFee: i % 5 === 0 ? 0 : 250,
      discount: i % 9 === 0 ? 200 : 0,
      paymentMethod: plan.payment,
      channel: plan.channel,
    }),
    `order ${i}`
  );
  created.push({ orderId: order.id, plan });
  const s = plan.status;
  if (s === "pending") continue;
  if (s === "cancelled") {
    must(await c.post(`/api/orders/${order.id}/cancel`, { reason: "Customer changed mind" }), "cancel");
    continue;
  }
  must(await c.post(`/api/orders/${order.id}/status`, { to: "confirmed" }), "confirm");
  if (plan.payment !== "cod" && s !== "confirmed") await c.post(`/api/payments/orders/${order.id}`, { amount: order.total, method: plan.payment, reference: `TXN${1000 + i}` });
  if (s === "confirmed") continue;
  if (s === "processing") {
    must(await c.post(`/api/orders/${order.id}/status`, { to: "processing" }), "processing");
    continue;
  }
  const ship = must(await c.post("/api/shipping/book", { orderId: order.id, courier: plan.courier }), `book ${i}`);
  plan.shipmentId = ship.id ?? ship.shipment?.id;
  const adv = async (...steps) => {
    for (const to of steps) must(await c.post(`/api/shipments/${plan.shipmentId}/advance`, { to }), `advance ${i} ${to}`);
  };
  if (s === "shipped") await adv("picked_up", "in_transit");
  if (s === "delivered") await adv("picked_up", "in_transit", "out_for_delivery", "delivered");
  if (s === "returned") await adv("picked_up", "in_transit", "out_for_delivery", "ready_for_return", "returning", "returned");
  if (s === "failed") await adv("picked_up", "out_for_delivery", "ready_for_return");
}

// ---------------------------------------------------------------------------
// AI chats: orders booked by the agent, questions, handoffs
// ---------------------------------------------------------------------------
const chats = [];
const say = async (type, from, name, text) => c.post(`/api/channels/${type}/simulate`, { from, name, kind: "text", text });
const AI_ORDERS = [
  ["923451234501", "Rida Hussain", "Printed Lawn 2pc", "House 4, Street 9, DHA Phase 5", "Lahore", "whatsapp"],
  ["923451234502", "Asad Mirza", "Kundan Jhumkay", "Flat 12, Bahria Town", "Rawalpindi", "whatsapp"],
  ["923451234503", "Maham Tariq", "Embroidered Lawn Suit 3pc", "Block 2, PECHS", "Karachi", "instagram"],
  ["923451234504", "Danish Ali", "Silver Bangles Set", "Canal View Society", "Lahore", "whatsapp"],
  ["923451234505", "Iqra Saleem", "Khussa Golden Tilla", "Hayatabad Phase 3", "Peshawar", "instagram"],
  ["923451234506", "Hassan Raza", "Pashmina Shawl", "Wah Cantt, Lalazar", "Wah", "whatsapp"],
  ["923451234507", "Anum Fatima", "Chikankari Kurta", "Askari 11", "Lahore", "whatsapp"],
];
for (const [k, [from, name, product, line, city, type]] of AI_ORDERS.entries()) {
  await say(type, from, name, "salam");
  await say(type, from, name, `${product} kitne ka hai?`);
  await say(type, from, name, "order karna hai");
  await say(type, from, name, `Product: ${product} x1\nNaam: ${name}\nAddress: ${line}\nCity: ${city}`);
  await say(type, from, name, "haan");
  chats.push({ from, type, ago: [1, 3, 6, 9, 14, 21, 27][k], ordered: true });
}
const QUESTIONS = [
  ["923451234511", "Sara", "Delivery kitne din mein hoti hai?", "whatsapp", 0],
  ["923451234512", "Owais", "Pearl Mala available hai?", "instagram", 2],
  ["923451234513", "Lubna", "Chiffon Dupatta ka price?", "whatsapp", 4],
  ["923451234514", "Junaid", "Mujhe kisi insaan se baat karni hai", "whatsapp", 0],
  ["923451234515", "Nadia", "order nahi mila abhi tak", "instagram", 1],
  ["923451234516", "Waqas", "Clutch Bag ke colours?", "whatsapp", 11],
  ["923451234517", "Hina", "Lawn suit sizes kya hain", "instagram", 17],
];
for (const [from, name, text, type, ago] of QUESTIONS) {
  await say(type, from, name, "salam");
  await say(type, from, name, text);
  chats.push({ from, type, ago, ordered: false });
}

// Stock running low on a few products (through the API, so stock alerts are created).
for (const [name, quantity] of [["Pearl Mala", 2], ["Peshawari Chappal", 0], ["Clutch Bag", 3], ["Chikankari Kurta", 6]]) {
  const p = products.find((x) => x.name === name);
  if (p) await c.post(`/api/products/${p.id}/stock`, { mode: "set", quantity, reason: "Stock count" });
}

// ---------------------------------------------------------------------------
// Move everything back in time (in-memory database only)
// ---------------------------------------------------------------------------
const mongo = new MongoClient(uri);
await mongo.connect();
const db = mongo.db();
const me = await db.collection("users").findOne({ email });
const sellerId = me._id;
const col = (n) => db.collection(n);

const at = (base, ms) => new Date(Math.min(base + ms, NOW - 5 * 60 * 1000));
const HOUR = 3600 * 1000;
const PAYOUT_DAYS = { tcs: 10, leopards: 10, mnp: 15, postex: 5, trax: 7 };

async function backdate(orderId, createdMs) {
  const o = await col("orders").findOne({ _id: new ObjectId(orderId) });
  const deliveryDays = 2 + Math.floor(rand() * 4);
  const times = {
    pending: createdMs,
    confirmed: createdMs + 2 * HOUR,
    processing: createdMs + 5 * HOUR,
    shipped: createdMs + 26 * HOUR,
    delivered: createdMs + deliveryDays * DAY + 3 * HOUR,
    return_initiated: createdMs + 3 * DAY + 4 * HOUR,
    returned: createdMs + 7 * DAY,
    cancelled: createdMs + 3 * HOUR,
  };
  const t = (k) => at(times[k], 0);
  const delta = createdMs - new Date(o.createdAt).getTime();
  const shift = (d) => (d ? new Date(Math.min(new Date(d).getTime() + delta, NOW - 60_000)) : d);
  const has = (k) => o.statusHistory.some((h) => h.status === k);
  await col("orders").updateOne(
    { _id: o._id },
    {
      $set: {
        createdAt: new Date(createdMs),
        updatedAt: t(o.status),
        confirmBy: new Date(createdMs + 24 * HOUR),
        statusHistory: o.statusHistory.map((h) => ({ ...h, at: t(h.status) })),
        auditLog: (o.auditLog ?? []).map((a) => ({ ...a, at: shift(a.at) })),
        confirmedAt: has("confirmed") ? t("confirmed") : null,
        pickedUpAt: o.pickedUpAt ? t("shipped") : null,
        shippedAt: has("shipped") ? t("shipped") : null,
        deliveredAt: o.deliveredAt ? t("delivered") : null,
        returnInitiatedAt: o.returnInitiatedAt ? t("return_initiated") : null,
        returnedAt: o.returnedAt ? t("returned") : null,
        cancelledAt: o.cancelledAt ? t("cancelled") : null,
      },
    }
  );
  const updated = await col("orders").findOne({ _id: o._id });
  for (const s of await col("shipments").find({ orderId: o._id }).toArray()) {
    const booked = at(createdMs, 20 * HOUR);
    const remitDays = PAYOUT_DAYS[s.courier] ?? 10;
    await col("shipments").updateOne(
      { _id: s._id },
      {
        $set: {
          createdAt: booked,
          bookedAt: booked,
          updatedAt: t(o.status),
          pickedUpAt: s.pickedUpAt ? t("shipped") : null,
          deliveredAt: s.deliveredAt ? updated.deliveredAt : null,
          returnedAt: s.returnedAt ? updated.returnedAt : null,
          trackingEvents: (s.trackingEvents ?? []).map((e, j, all) => ({ ...e, at: at(booked.getTime() + ((times.delivered - booked.getTime()) * j) / Math.max(1, all.length - 1), 0) })),
          "codRemittance.expectedAt": s.deliveredAt ? new Date(updated.deliveredAt.getTime() + remitDays * DAY) : s.codRemittance?.expectedAt ?? null,
        },
      }
    );
  }
  for (const e of await col("ledgerentries").find({ orderId: o._id }).toArray()) {
    const when = e.type === "cod_expected" ? updated.deliveredAt ?? shift(e.occurredAt) : e.type === "return_charge" ? updated.returnedAt ?? shift(e.occurredAt) : e.type === "shipping_charge" ? at(createdMs, 20 * HOUR) : shift(e.occurredAt);
    const due = e.type === "cod_expected" ? new Date(when.getTime() + (PAYOUT_DAYS[e.courier] ?? 10) * DAY) : shift(e.dueAt);
    await col("ledgerentries").updateOne({ _id: e._id }, { $set: { occurredAt: when, createdAt: when, dueAt: due, settledAt: e.settledAt ? when : null } });
  }
  await col("payments").updateMany({ orderId: o._id }, [{ $set: { createdAt: at(createdMs, 3 * HOUR), updatedAt: at(createdMs, 3 * HOUR), verifiedAt: { $cond: [{ $ifNull: ["$verifiedAt", false] }, at(createdMs, 3 * HOUR), null] } } }]);
  for (const n of await col("notifications").find({ sellerId, "data.orderId": orderId }).toArray()) {
    const when = n.type === "new_order" ? new Date(createdMs) : n.type === "courier_return" ? at(times.return_initiated, 0) : n.type === "payment_received" ? at(createdMs, 3 * HOUR) : shift(n.createdAt);
    await col("notifications").updateOne({ _id: n._id }, { $set: { createdAt: when, updatedAt: when } });
  }
  return updated;
}

const startOfPkDay = (ms) => {
  const d = new Date(ms + 5 * HOUR);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 5 * HOUR;
};
const finalOrders = [];
for (const { orderId, plan } of created) {
  let createdMs = startOfPkDay(NOW - plan.ago * DAY) + plan.hour * HOUR + Math.floor(rand() * 50) * 60_000;
  if (createdMs > NOW - 20 * 60_000) createdMs = NOW - (20 + Math.floor(rand() * 200)) * 60_000;
  finalOrders.push(await backdate(orderId, createdMs));
}

// AI conversations and their orders.
for (const chat of chats) {
  const conv = await col("conversations").findOne({ sellerId, customerHandle: { $in: [chat.from, `+${chat.from}`] } });
  if (!conv) continue;
  const startMs = Math.min(startOfPkDay(NOW - chat.ago * DAY) + (10 + Math.floor(rand() * 10)) * HOUR, NOW - 30 * 60_000);
  const msgs = await col("messages").find({ conversationId: conv._id }).sort({ createdAt: 1 }).toArray();
  const first = msgs[0] ? new Date(msgs[0].createdAt).getTime() : startMs;
  const delta = startMs - first;
  const mv = (d) => (d ? new Date(new Date(d).getTime() + delta) : d);
  for (const m of msgs) await col("messages").updateOne({ _id: m._id }, { $set: { createdAt: mv(m.createdAt), updatedAt: mv(m.createdAt), sentAt: mv(m.sentAt), deliveredAt: mv(m.deliveredAt) } });
  await col("conversations").updateOne(
    { _id: conv._id },
    { $set: { createdAt: new Date(startMs), lastInboundAt: mv(conv.lastInboundAt), lastOutboundAt: mv(conv.lastOutboundAt), lastMessageAt: mv(conv.lastMessageAt), handoffAt: mv(conv.handoffAt) } }
  );
  for (const orderId of conv.orderIds ?? []) {
    const o = await backdate(orderId.toString(), startMs + 4 * 60_000);
    // Most AI orders from earlier days were confirmed and delivered.
    if (chat.ago > 2) {
      await col("orders").updateOne(
        { _id: o._id },
        {
          $set: {
            status: "delivered",
            confirmedAt: new Date(startMs + 2 * HOUR),
            shippedAt: new Date(startMs + DAY),
            deliveredAt: new Date(startMs + 2 * DAY + 5 * HOUR),
            paymentStatus: "paid",
            amountPaid: o.total,
            statusHistory: [
              ...o.statusHistory,
              ...["confirmed", "processing", "shipped", "delivered"].map((status, j) => ({ status, at: new Date(startMs + [2 * HOUR, 5 * HOUR, DAY, 2 * DAY + 5 * HOUR][j]), by: { type: "seller", id: sellerId } })),
            ],
          },
        }
      );
    }
  }
  for (const n of await col("notifications").find({ sellerId, "data.orderId": { $in: (conv.orderIds ?? []).map(String) } }).toArray()) {
    await col("notifications").updateOne({ _id: n._id }, { $set: { createdAt: new Date(startMs + 4 * 60_000) } });
  }
}

// COD the couriers already paid: settle everything due more than 3 days ago, except one late Leopards parcel.
const codRows = await col("ledgerentries").find({ sellerId, type: "cod_expected", status: "pending" }).sort({ dueAt: 1 }).toArray();
let keptOverdue = false;
for (const e of codRows) {
  if (!e.dueAt || new Date(e.dueAt).getTime() > NOW - 3 * DAY) continue;
  if (!keptOverdue && new Date(e.dueAt).getTime() > NOW - 12 * DAY) {
    keptOverdue = true;
    continue;
  }
  const paidAt = new Date(new Date(e.dueAt).getTime() - DAY);
  await col("ledgerentries").updateOne({ _id: e._id }, { $set: { status: "settled", settledAmount: e.amount, settledAt: paidAt } });
  await col("ledgerentries").insertOne({
    sellerId,
    type: "cod_received",
    direction: "credit",
    amount: e.amount,
    status: "settled",
    orderId: e.orderId,
    shipmentId: e.shipmentId ?? null,
    courier: e.courier ?? null,
    reference: `REM-${paidAt.toISOString().slice(0, 10)}`,
    description: "COD remittance",
    occurredAt: paidAt,
    settledAt: paidAt,
    settledAmount: 0,
    createdBy: { type: "system", id: null },
    createdAt: paidAt,
    updatedAt: paidAt,
  });
  await col("shipments").updateOne({ _id: e.shipmentId }, { $set: { "codRemittance.status": "remitted", "codRemittance.remittedAt": paidAt, "codRemittance.amount": e.amount } });
}

// Return requests (customers' reasons) for a few delivered orders, one still waiting for review.
const delivered = finalOrders.filter((o) => o.status === "delivered" && o.deliveredAt);
const REASONS = ["size_issue", "size_issue", "damaged", "not_as_described", "wrong_item", "changed_mind"];
for (const [k, o] of delivered.slice(-18).filter((_, j) => j % 3 === 0).entries()) {
  const when = new Date(Math.min(new Date(o.deliveredAt).getTime() + 2 * DAY, NOW - HOUR));
  const status = k === 0 ? "requested" : k % 2 ? "completed" : "approved";
  const item = o.items[0];
  const { insertedId } = await col("returnrequests").insertOne({
    sellerId,
    orderId: o._id,
    customerId: o.customerId,
    type: REASONS[k % REASONS.length] === "damaged" ? "damaged" : "return",
    reason: REASONS[k % REASONS.length],
    description: "Customer asked for a return.",
    items: [{ orderItemId: item._id, productId: item.productId, name: item.name, quantity: 1, reason: REASONS[k % REASONS.length] }],
    photos: [],
    status,
    resolution: "refund",
    requestedAmount: item.unitPrice,
    returnShippingPaidBy: "seller",
    statusHistory: [{ status, at: when, by: { type: "customer" } }],
    auditLog: [],
    requestedBy: { type: "customer" },
    isDispute: false,
    requiresReturn: true,
    createdAt: when,
    updatedAt: when,
  });
  if (status === "requested") {
    await col("notifications").insertOne({ sellerId, type: "return_requested", severity: "warning", title: `Return request — ${o.orderNumber}`, body: "Size / fit issue. The customer wants a refund.", link: `/dashboard/returns/${insertedId}`, data: { returnRequestId: String(insertedId), orderId: String(o._id) }, dedupeKey: null, readAt: null, emailedAt: null, createdAt: when, updatedAt: when });
  }
}

// A bank-transfer screenshot waiting to be checked.
const unpaid = finalOrders.find((o) => o.paymentMethod === "bank_transfer" && o.paymentStatus === "unpaid" && o.status !== "cancelled");
if (unpaid) {
  const when = new Date(NOW - 40 * 60_000);
  await col("payments").insertOne({ sellerId, orderId: unpaid._id, customerId: unpaid.customerId, method: "bank_transfer", provider: "manual", amount: 0, expectedAmount: unpaid.total, claimedAmount: unpaid.total, status: "submitted", proof: { reference: "IBFT-889201", senderName: unpaid.customerSnapshot?.name, uploadedAt: when }, auditLog: [], createdAt: when, updatedAt: when });
  await col("notifications").insertOne({ sellerId, type: "payment_proof", severity: "info", title: `Payment screenshot for ${unpaid.orderNumber}`, body: `${unpaid.customerSnapshot?.name} says they sent Rs ${unpaid.total.toLocaleString("en-US")} by Bank Transfer. Please check and approve.`, link: "/dashboard/payments?tab=proofs", data: { orderId: String(unpaid._id) }, dedupeKey: null, readAt: null, emailedAt: null, createdAt: when, updatedAt: when });
}

// Customers: first-seen date = first order; products existed before the first order.
for (const cust of await col("customers").find({ sellerId }).toArray()) {
  const first = await col("orders").find({ customerId: cust._id }).sort({ createdAt: 1 }).limit(1).next();
  const last = await col("orders").find({ customerId: cust._id }).sort({ createdAt: -1 }).limit(1).next();
  if (first) await col("customers").updateOne({ _id: cust._id }, { $set: { createdAt: first.createdAt, "stats.lastOrderAt": last.createdAt } });
}
await col("products").updateMany({ sellerId }, { $set: { createdAt: new Date(NOW - 95 * DAY) } });

// Older notifications have been seen; keep the last couple of days unread. Never email the backlog.
await col("notifications").updateMany({ sellerId, createdAt: { $lt: new Date(NOW - 2 * DAY) } }, { $set: { readAt: new Date(NOW - DAY) } });
await col("notifications").updateMany({ sellerId }, { $set: { emailStatus: "skipped" } });

const counts = await col("orders").aggregate([{ $match: { sellerId } }, { $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
console.log(`Seeded ${products.length} products, ${(await col("orders").countDocuments({ sellerId }))} orders (${counts.map((x) => `${x._id} ${x.n}`).join(", ")}), ${chats.length} chats for ${email}`);
await mongo.close();
