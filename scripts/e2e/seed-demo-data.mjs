#!/usr/bin/env node
/**
 * Fills the demo seller with realistic data through the public APIs (for screenshots):
 * ~15 products (categories, variants, photos, low/out of stock), ~10 customers and ~20 orders
 * across every status. Run against `dev-memory` only:
 *
 *   BASE_URL=http://localhost:3110 node scripts/e2e/seed-demo-data.mjs [email]
 */
import { Client, pngFile } from "./lib.mjs";

const email = process.argv[2] || "demo@karobar.shop";
const c = new Client("seed", { "x-forwarded-for": "10.9.9.9" });
const must = (r, what) => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.data;
};

must(await c.post("/api/auth/login", { emailOrPhone: email, password: "Demo1234" }), "login");

const cats = {};
for (const name of ["Lawn suits", "Dupattas", "Shoes", "Jewellery"]) {
  cats[name] = must(await c.post("/api/categories", { name }), `category ${name}`).category.id;
}

const PRODUCTS = [
  { name: "Embroidered Lawn Suit 3pc", price: 4500, salePrice: 3999, stockQuantity: 25, categoryId: cats["Lawn suits"], variants: [{ name: "Size", options: ["S", "M", "L", "XL"], priceModifier: 0 }], photos: 2 },
  { name: "Printed Lawn 2pc", price: 2800, stockQuantity: 40, categoryId: cats["Lawn suits"], photos: 1 },
  { name: "Chikankari Kurta", price: 3500, stockQuantity: 3, lowStockThreshold: 5, categoryId: cats["Lawn suits"], variants: [{ name: "Size", options: ["S", "M", "L"], priceModifier: 0 }, { name: "Color", options: ["White", "Pink"], priceModifier: 200 }] },
  { name: "Silk Dupatta – Bottle Green", price: 1800, stockQuantity: 12, categoryId: cats["Dupattas"], photos: 1 },
  { name: "Chiffon Dupatta", price: 1200, stockQuantity: 0, categoryId: cats["Dupattas"] },
  { name: "Khussa – Golden Tilla Work Handmade", price: 2200, stockQuantity: 9, categoryId: cats["Shoes"], variants: [{ name: "Size", options: ["36", "37", "38", "39", "40"], priceModifier: 0 }] },
  { name: "Peshawari Chappal", price: 3200, stockQuantity: 2, lowStockThreshold: 4, categoryId: cats["Shoes"] },
  { name: "Kundan Jhumkay", price: 950, stockQuantity: 30, categoryId: cats["Jewellery"], photos: 1 },
  { name: "Silver Bangles (set of 6)", price: 1500, stockQuantity: 18, categoryId: cats["Jewellery"] },
  { name: "Pearl Mala", price: 2600, stockQuantity: 7, categoryId: cats["Jewellery"] },
  { name: "Winter Shawl – Pashmina Blend", price: 5200, salePrice: 4700, stockQuantity: 6, categoryId: cats["Dupattas"] },
  { name: "Kids Kurta Pajama", price: 1900, stockQuantity: 14, variants: [{ name: "Age", options: ["2-3", "4-5", "6-7"], priceModifier: 0 }] },
  { name: "Mehndi Cones (pack of 12)", price: 600, stockQuantity: 50 },
  { name: "Clutch Bag", price: 2100, stockQuantity: 4, lowStockThreshold: 5 },
  { name: "Draft: Velvet Suit", price: 8900, stockQuantity: 5, status: "draft" },
];

const products = [];
for (const { photos = 0, ...p } of PRODUCTS) {
  const product = must(await c.post("/api/products", p), `product ${p.name}`).product;
  if (photos) {
    const form = new FormData();
    for (let i = 0; i < photos; i++) form.append("files", pngFile(`p${i}.png`));
    must(await c.upload(`/api/products/${product.id}/images`, form), "photos");
  }
  products.push(product);
}

const CUSTOMERS = [
  ["Ayesha Siddiqui", "0300 1110001", "House 12, Block C, Gulberg III", "Lahore"],
  ["Bilal Ahmed", "0301 1110002", "Flat 4, Clifton Block 5", "Karachi"],
  ["Fatima Noor", "0321 1110003", "Street 7, F-10/2", "Islamabad"],
  ["Hamza Iqbal", "0333 1110004", "Mohalla Islampura, near Jamia Masjid", "Faisalabad"],
  ["Mehwish Raza", "0345 1110005", "House 88, Satellite Town", "Rawalpindi"],
  ["Usman Tariq", "0302 1110006", "Saddar Bazar, Shop 3", "Peshawar"],
  ["Sadia Khan", "0313 1110007", "Cantt, Lane 2", "Multan"],
  ["Zainab Shah", "0334 1110008", "Model Town Ext.", "Lahore"],
  ["Imran Qureshi", "0346 1110009", "Hyderabad Colony", "Hyderabad"],
  ["Nida Farooq", "0311 1110010", "DHA Phase 6, Street 21, House 140-B, very long address line to test wrapping", "Karachi"],
];

const pick = (i) => products[i % 14];
const lineFor = (p, qty = 1) => ({
  productId: p.id,
  quantity: qty,
  variantSelection: (p.variants ?? []).map((v) => ({ name: v.name, option: v.options[0] })),
});

const STATUS_PATHS = {
  pending: [],
  confirmed: ["confirmed"],
  processing: ["confirmed", "processing"],
  shipped: ["confirmed", "processing", "shipped"],
  delivered: ["confirmed", "processing", "shipped", "delivered"],
  return_initiated: ["confirmed", "processing", "shipped", "return_initiated"],
  returned: ["confirmed", "processing", "shipped", "return_initiated", "returned"],
};
const PLAN = [
  "pending", "pending", "pending", "pending", "confirmed", "confirmed", "processing", "processing", "shipped", "shipped",
  "delivered", "delivered", "delivered", "delivered", "cancelled", "cancelled", "return_initiated", "returned", "delivered", "pending",
];

let n = 0;
for (const [i, status] of PLAN.entries()) {
  const [name, phone, line1, city] = CUSTOMERS[i % CUSTOMERS.length];
  const items = [lineFor(pick(i * 3 + 1), 1 + (i % 2))];
  if (i % 3 === 0) items.push(lineFor(pick(i * 3 + 7), 1));
  if (items.some((it) => ["Chiffon Dupatta"].includes(products.find((p) => p.id === it.productId)?.name))) items.splice(0, items.length, lineFor(products[1], 1));
  const body = (lines) => ({
    customer: { name, phone },
    items: lines,
    shippingAddress: { line1, city },
    shippingFee: i % 4 === 0 ? 0 : 250,
    discount: i % 5 === 0 ? 200 : 0,
    paymentMethod: i % 6 === 0 ? "bank_transfer" : i % 7 === 0 ? "jazzcash" : "cod",
    channel: ["manual", "whatsapp", "instagram"][i % 3],
    customerNote: i % 4 === 1 ? "Please call before delivery" : undefined,
  });
  let res = await c.post("/api/orders", body(items));
  if (res.status === 409) res = await c.post("/api/orders", body([lineFor(products[12], 2)])); // ran out: mehndi cones
  const order = must(res, `order ${i}`);
  if (status === "cancelled") must(await c.post(`/api/orders/${order.id}/cancel`, { reason: "Customer changed mind" }), "cancel");
  else for (const to of STATUS_PATHS[status]) must(await c.post(`/api/orders/${order.id}/status`, { to }), `status ${to}`);
  if (i % 5 === 2) must(await c.post(`/api/orders/${order.id}/notes`, { text: "Customer asked for gift wrapping." }), "note");
  n++;
}

// One blocked customer.
const list = must(await c.get("/api/customers?search=Usman"), "customers");
if (list.items?.[0]) must(await c.post(`/api/customers/${list.items[0].id}/block`, { blocked: true, reason: "Refused 3 parcels" }), "block");

console.log(`Seeded ${products.length} products, ${CUSTOMERS.length} customers, ${n} orders for ${email}`);
