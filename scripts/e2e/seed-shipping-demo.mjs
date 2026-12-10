#!/usr/bin/env node
/**
 * Adds shipping demo data for the demo seller (run after seed-demo-data.mjs, dev-memory only):
 * orders to book, booked parcels (one with a pickup), parcels on the way, a failed delivery,
 * a weight dispute and delivered / returned parcels — all on the test courier.
 *
 *   BASE_URL=http://localhost:3131 node scripts/e2e/seed-shipping-demo.mjs [email]
 */
import { Client } from "./lib.mjs";

const email = process.argv[2] || "demo@karobar.shop";
const c = new Client("ship-seed", { "x-forwarded-for": "10.9.9.8" });
const must = (r, what) => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.data;
};

must(await c.post("/api/auth/login", { emailOrPhone: email, password: "Demo1234" }), "login");
const products = must(await c.get("/api/products?limit=50&status=active"), "products").items.filter((p) => p.stockQuantity > 5 && !(p.variants ?? []).length);

const PEOPLE = [
  ["Hira Aslam", "0300 2220001", "House 22, Street 9, F-8/3", "Islamabad"],
  ["Kamran Akmal", "0301 2220002", "Flat 3B, Gulshan-e-Iqbal Block 13", "Karachi"],
  ["Rabia Anwar", "0321 2220003", "Peoples Colony No. 1, House 77", "Faisalabad"],
  ["Shahid Mehmood", "0333 2220004", "Near Committee Chowk, Satellite Town", "Pindi"],
  ["Mariam Butt", "0345 2220005", "Main Bazaar, Shop 4", "Gilgit"],
  ["Adeel Raza", "0302 2220006", "Bosan Road, Gulgasht Colony", "Multan"],
  ["Saba Javed", "0313 2220007", "Latifabad Unit 7, House 210", "Hyderabad"],
  ["Tariq Jamil", "0334 2220008", "University Town, Street 4", "Peshawar"],
  ["Ayesha Noor", "0346 2220009", "Johar Town Block R", "Lahore"],
  ["Faraz Ali", "0311 2220010", "Jinnah Road, near Meezan Chowk", "Quetta"],
  ["Uzma Khalid", "0312 2220011", "Model Colony, House 15", "Sialkot"],
  ["Noman Ijaz", "0314 2220012", "Saddar, Bank Road", "Abbottabad"],
];

const orders = [];
for (const [i, [name, phone, line1, city]] of PEOPLE.entries()) {
  const p = products[i % products.length];
  const order = must(
    await c.post("/api/orders", { customer: { name, phone }, items: [{ productId: p.id, quantity: 1 + (i % 2) }], shippingAddress: { line1, city }, shippingFee: 250, paymentMethod: i === 3 ? "bank_transfer" : "cod", channel: "whatsapp" }),
    `order ${i}`
  );
  must(await c.post(`/api/orders/${order.id}/status`, { to: "confirmed" }), "confirm");
  orders.push(order);
}

// orders 0-2 stay "to book". Book the rest.
const couriers = [null, null, null, "leopards", "tcs", "postex", "leopards", "mnp", "tcs", "leopards", "trax", "postex"];
const ship = {};
for (let i = 3; i < orders.length; i++) {
  ship[i] = must(await c.post("/api/shipping/book", { orderId: orders[i].id, ...(couriers[i] ? { courier: couriers[i] } : {}) }), `book ${i}`);
}
const adv = async (i, ...steps) => {
  for (const step of steps) must(await c.post(`/api/shipments/${ship[i].id}/advance`, typeof step === "string" ? { to: step } : step), `advance ${i}`);
};
must(await c.post("/api/shipping/pickup", { shipmentIds: [ship[4].id] }), "pickup");
await adv(5, "picked_up", "in_transit");
await adv(6, "picked_up", "in_transit", "out_for_delivery");
await adv(7, "picked_up", "out_for_delivery", "ready_for_return"); // failed delivery (M&P)
await adv(8, { to: "picked_up", billedWeightGrams: 2600 }, "in_transit"); // weight dispute
await adv(9, "picked_up", "out_for_delivery", "ready_for_return"); // Leopards: re-attempt possible
await adv(10, "picked_up", "in_transit", "out_for_delivery", "delivered");
await adv(11, "picked_up", "out_for_delivery", "ready_for_return", "returning", "returned");

console.log(`Shipping demo: ${orders.length} orders, ${Object.keys(ship).length} shipments. Problem order: ${orders[7].id} · in transit: ${orders[6].id} · to book: ${orders[1].id} · shipment: ${ship[3].id}`);
