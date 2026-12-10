#!/usr/bin/env node
/**
 * End-to-end HTTP walk-through of the Phase 1 seller workflow against a running dev server
 * (`PORT=3110 node scripts/dev-memory.mjs -p 3110`). Never point it at a real database.
 *
 *   BASE_URL=http://localhost:3110 [SERVER_LOG=$TMPDIR/karobar-dev.log] node scripts/e2e/api-journey.mjs
 *
 * Covers: OTP sign-up → onboarding (incl. first product via /api/products) → settings → logout →
 * OTP + password login; catalog (categories, variants, images, stock, alerts, CSV); orders
 * (create, status machine, cancel/restock, edit lock, RTO, notes, audit, CSV); customers
 * (segments, block); settings COD limit; admin impersonation; isolation and leak checks.
 */
import { readFileSync } from "node:fs";

import { Client, check, leakedKeys, pngFile, section, summary } from "./lib.mjs";

/** devCode (dev server) or the code logged by SMS_PROVIDER=console (SERVER_LOG, production build). */
function codeFor(res, phoneLocal) {
  if (res.data?.devCode) return res.data.devCode;
  const e164 = `+92${phoneLocal.replace(/\D/g, "").slice(1)}`;
  const log = process.env.SERVER_LOG ? readFileSync(process.env.SERVER_LOG, "utf8") : "";
  return log.split("\n").filter((l) => l.includes(`[sms:console] to ${e164}`)).at(-1)?.match(/\b(\d{6})\b/)?.[1];
}

const ip = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const rnd = () => String(Math.floor(1_000_000 + Math.random() * 8_999_999));
const allBodies = [];
const track = (r) => {
  if (r && r.body && typeof r.body === "object") allBodies.push(r.body);
  return r;
};

// ---------------------------------------------------------------------------
section("1. New seller: OTP sign-up → onboarding → settings → logout → login");
// ---------------------------------------------------------------------------
const phone = `0333${rnd()}`;
const email = `seller${rnd()}@example.com`;
const seller = new Client("seller", { "x-forwarded-for": ip() });

let r = track(await seller.post("/api/auth/otp/request", { phone, purpose: "signup" }));
check("otp request signup 200", r.status === 200, r.body);
const signupCode = codeFor(r, phone);
check("OTP code available (devCode or server log)", /^\d{6}$/.test(signupCode ?? ""), r.data);

r = track(
  await seller.post("/api/auth/otp/verify", {
    purpose: "signup",
    phone,
    code: signupCode,
    fullName: "Sana Tariq",
    businessName: "Sana's Kitchen",
    email,
    password: "Secret123",
  })
);
check("signup 201", r.status === 201, r.body);
check("signup redirects to onboarding", r.data?.redirectTo === "/dashboard/onboarding", r.data);
check("signup sets cookie", seller.cookies.has("auth_token"));

r = track(await seller.get("/api/me"));
check("/api/me after signup", r.status === 200 && r.data?.user, r.body);
check("me has an id", Boolean(r.data?.user?.id), r.data);

r = track(await seller.get("/api/onboarding"));
check("onboarding starts at business", r.data?.onboarding?.step === "business", r.data?.onboarding);

r = track(await seller.patch("/api/onboarding", { step: "product", action: "skip" }));
check("cannot skip ahead in onboarding (409)", r.status === 409, r.body);

r = track(await seller.patch("/api/onboarding", { step: "business", businessName: "Sana's Kitchen", category: "food_bakery" }));
check("onboarding step 1", r.status === 200, r.body);
r = track(await seller.patch("/api/onboarding", { step: "location", city: "Karachi", province: "Sindh", address: "Shop 4, Tariq Road" }));
check("onboarding step 2", r.status === 200, r.body);

// Step 3 does exactly what the wizard does.
r = track(await seller.post("/api/products", { name: "Chicken Biryani (1 kg)", price: 1800, stockQuantity: 10, description: "Spicy", status: "active" }));
check("onboarding step 3 creates product via /api/products", r.status === 201 && r.data?.product?.id, r.body);
const firstProductId = r.data?.product?.id;
r = track(await seller.patch("/api/onboarding", { step: "product", action: "done" }));
check("onboarding step 3 done", r.status === 200, r.body);
r = track(await seller.patch("/api/onboarding", { step: "channel", action: "skip" }));
check("onboarding step 4", r.status === 200 && r.data?.onboarding?.completed === true, r.data?.onboarding);

r = track(await seller.get("/api/products"));
check("first product listed", r.data?.items?.some((p) => p.id === firstProductId), r.data);

// Settings
r = track(await seller.get("/api/settings"));
check("settings GET", r.status === 200, r.body);
r = track(await seller.patch("/api/settings/profile", { description: "Home-cooked food", contactPhone: "0300 1112223" }));
check("profile save", r.status === 200, r.body);
const logoForm = new FormData();
logoForm.append("logo", pngFile("logo.png"));
r = track(await seller.upload("/api/settings/logo", logoForm));
check("logo upload", r.status === 200 && r.data?.profile?.logoUrl, r.body);
if (r.data?.profile?.logoUrl) {
  const logo = await new Client().get(r.data.profile.logoUrl, { raw: true });
  check("logo served publicly", logo.status === 200, logo.status);
}
const day = { open: "10:00", close: "22:00", closed: false };
const hours = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, d === "fri" ? { ...day, closed: true } : day]));
r = track(await seller.put("/api/settings/hours", { operatingHours: hours }));
if (r.status === 405) r = track(await seller.patch("/api/settings/hours", { operatingHours: hours }));
check("hours save", r.status === 200, r.body);
r = track(await seller.patch("/api/settings/orders", { codLimit: 5000, confirmSlaHours: 12 }));
check("order settings save", r.status === 200, r.body);

// Logout
r = track(await seller.post("/api/auth/logout"));
check("logout 200", r.status === 200, r.body);
check("logout clears cookie", !seller.cookies.has("auth_token"));
r = await seller.get("/api/me");
check("me after logout 401", r.status === 401, r.status);

// Login by OTP
r = track(await seller.post("/api/auth/otp/request", { phone, purpose: "login" }));
check("otp login request", r.status === 200, r.body);
r = track(await seller.post("/api/auth/otp/verify", { purpose: "login", phone, code: codeFor(r, phone) }));
check("otp login", r.status === 200 && seller.cookies.has("auth_token"), r.body);
check("otp login → dashboard (onboarding done)", r.data?.redirectTo === "/dashboard", r.data);
await seller.post("/api/auth/logout");

// Wrong password, then email/password login
r = await seller.post("/api/auth/login", { emailOrPhone: email, password: "Wrong1234" });
check("wrong password 401", r.status === 401, r.body);
r = track(await seller.post("/api/auth/login", { emailOrPhone: email.toUpperCase(), password: "Secret123" }));
check("email/password login (case-insensitive email)", r.status === 200, r.body);
r = track(await seller.post("/api/auth/login", { emailOrPhone: phone, password: "Secret123" }));
check("phone/password login", r.status === 200, r.body);

// ---------------------------------------------------------------------------
section("2. Catalog");
// ---------------------------------------------------------------------------
r = track(await seller.post("/api/categories", { name: "Rice dishes" }));
check("create category", r.status === 201, r.body);
const catId = r.data?.category?.id;
r = track(await seller.post("/api/categories", { name: "rice dishes" }));
check("duplicate category rejected", r.status === 409 || r.status === 400, r.status);

r = track(
  await seller.post("/api/products", {
    name: "Lawn Suit",
    price: 3000,
    salePrice: 2500,
    categoryId: catId,
    stockQuantity: 8,
    lowStockThreshold: 3,
    variants: [
      { name: "Size", options: ["S", "M", "L"], priceModifier: 0 },
      { name: "Fabric", options: ["Lawn", "Silk"], priceModifier: 500 },
    ],
  })
);
check("create product with variants", r.status === 201, r.body);
const suitId = r.data?.product?.id;
check("product sku generated", Boolean(r.data?.product?.sku), r.data?.product);

const imgs = new FormData();
imgs.append("files", pngFile("a.png"));
imgs.append("files", pngFile("b.png"));
r = track(await seller.upload(`/api/products/${suitId}/images`, imgs));
check("upload 2 images", r.status === 201 && r.data?.product?.images?.length === 2, r.body);
const imageIds = (r.data?.product?.images ?? []).map((i) => i.id);
r = track(await seller.patch(`/api/products/${suitId}/images`, { imageIds: [...imageIds].reverse() }));
check("reorder images", r.status === 200 && r.data?.product?.images?.[0]?.id === imageIds[1], r.body);

r = track(await seller.patch(`/api/products/${suitId}`, { name: "Lawn Suit 3pc", description: "Printed lawn" }));
check("edit product", r.status === 200 && r.data?.product?.name === "Lawn Suit 3pc", r.body);


r = track(await seller.post(`/api/products/${suitId}/stock`, { mode: "set", quantity: 10 }));
check("stock set", r.data?.product?.stockQuantity === 10, r.body);
r = track(await seller.post(`/api/products/${suitId}/stock`, { mode: "add", quantity: 2 }));
check("stock add", r.data?.product?.stockQuantity === 12, r.body);
r = track(await seller.post(`/api/products/${suitId}/stock`, { mode: "remove", quantity: 50 }));
check("stock remove below 0 rejected", r.status === 400, r.body);
r = track(await seller.post(`/api/products/${suitId}/stock`, { mode: "remove", quantity: 10 }));
check("stock remove → low", r.data?.product?.stockQuantity === 2 && r.data?.product?.isLowStock, r.body);
r = track(await seller.post(`/api/products/${suitId}/stock`, { mode: "set", quantity: 0 }));
check("stock 0 → out_of_stock", r.data?.product?.status === "out_of_stock", r.data?.product?.status);
r = track(await seller.post(`/api/products/${suitId}/stock`, { mode: "set", quantity: 6 }));
check("stock back → active", r.data?.product?.status === "active", r.data?.product?.status);

r = await seller.get("/api/products/import/template", { raw: true });
check("csv template", r.status === 200 && /name/.test(r.text) && /price/.test(r.text), r.text?.slice(0, 200));

const csv = ["name,price,stock,category,sku", "Kheer Cup,250,20,Desserts,", "Bad Row,abc,5,,", ",100,1,,", "Zarda,300,-2,,"].join("\n");
const dry = new FormData();
dry.append("file", new File([csv], "products.csv", { type: "text/csv" }));
dry.append("mode", "dry_run");
r = track(await seller.upload("/api/products/import", dry));
check("csv dry run", r.status === 200, r.body);
console.log("   dry run:", JSON.stringify(r.data).slice(0, 300));
const commit = new FormData();
commit.append("file", new File([csv], "products.csv", { type: "text/csv" }));
commit.append("mode", "commit");
r = track(await seller.upload("/api/products/import", commit));
check("csv commit", r.status === 200, r.body);
r = track(await seller.get("/api/products?search=Kheer"));
check("imported product present", r.data?.items?.length === 1, r.data);
const kheerId = r.data?.items?.[0]?.id;
r = await seller.get("/api/products/export", { raw: true });
check("csv export", r.status === 200 && /Kheer Cup/.test(r.text), r.text?.slice(0, 200));

// ---------------------------------------------------------------------------
section("3. Orders & customers");
// ---------------------------------------------------------------------------
// Seller's COD limit was set to 5,000 above.
const addr = { line1: "House 5, Street 2, DHA", city: "Karachi" };
r = track(
  await seller.post("/api/orders", {
    customer: { name: "Ali Raza", phone: "0321 5556667" },
    items: [{ productId: suitId, quantity: 2, variantSelection: [{ name: "Size", option: "M" }, { name: "Fabric", option: "Silk" }] }],
    shippingAddress: addr,
    shippingFee: 200,
  })
);
check("COD limit from settings enforced (6,200 > 5,000)", r.status === 422 && r.body?.code === "COD_LIMIT", r.body);

r = track(
  await seller.post("/api/orders", {
    customer: { name: "Ali Raza", phone: "0321 5556667" },
    items: [{ productId: suitId, quantity: 1, variantSelection: [{ name: "Size", option: "M" }, { name: "Fabric", option: "Silk" }] }],
    shippingAddress: addr,
    shippingFee: 200,
  })
);
check("create order with variant", r.status === 201, r.body);
const order1 = r.data;
check("variant price = sale 2500 + 500", order1?.items?.[0]?.unitPrice === 3000, order1?.items?.[0]);
check("confirmBy uses SLA 12h", order1 && Math.abs(new Date(order1.confirmBy) - new Date(order1.createdAt) - 12 * 3600e3) < 60e3, { confirmBy: order1?.confirmBy, createdAt: order1?.createdAt });

r = track(await seller.get(`/api/products/${suitId}`));
check("stock reserved on order (6 → 5)", r.data?.product?.stockQuantity === 5, r.data?.product?.stockQuantity);

r = track(
  await seller.post("/api/orders", {
    customer: { name: "Ali Raza", phone: "0321 5556667" },
    items: [{ productId: kheerId, quantity: 999 }],
    shippingAddress: addr,
    paymentMethod: "bank_transfer",
  })
);
check("out-of-stock line error", r.status === 409 && r.body?.errors?.["items.0.quantity"], r.body);

r = track(await seller.post("/api/orders", { customer: { name: "Ali Raza", phone: "0321 5556667" }, items: [{ productId: suitId, quantity: 1 }], shippingAddress: addr }));
check("missing variant choice → 422", r.status === 422, r.body);

for (const to of ["confirmed", "processing", "shipped"]) {
  r = track(await seller.post(`/api/orders/${order1?.id}/status`, { to }));
  check(`order → ${to}`, r.status === 200 && r.data?.status === to, r.body);
}
r = track(await seller.patch(`/api/orders/${order1?.id}`, { shippingFee: 100 }));
check("edit locked after pickup", r.status === 409 && r.body?.code === "ORDER_LOCKED", r.body);
r = track(await seller.post(`/api/orders/${order1?.id}/cancel`, {}));
check("cancel after pickup → RTO warning", r.status === 409 && r.body?.code === "RTO_WARNING", r.body);
r = track(await seller.post(`/api/orders/${order1?.id}/status`, { to: "delivered" }));
check("order → delivered", r.data?.status === "delivered", r.body);
r = track(await seller.post(`/api/orders/${order1?.id}/notes`, { text: "Customer happy" }));
check("add note", r.status === 201, r.body);
r = track(await seller.get(`/api/orders/${order1?.id}/audit`));
check("audit log has entries", Array.isArray(r.data) && r.data.length >= 5, r.data);

// Cancel before pickup restocks
r = track(await seller.post("/api/orders", { customer: { name: "Hina Shah", phone: "0300 7778889" }, items: [{ productId: kheerId, quantity: 3 }], shippingAddress: addr }));
check("order 2 created", r.status === 201, r.body);
const order2 = r.data;
let kheer = (await seller.get(`/api/products/${kheerId}`)).data?.product;
check("kheer reserved 20 → 17", kheer?.stockQuantity === 17, kheer?.stockQuantity);
r = track(await seller.post(`/api/orders/${order2?.id}/status`, { to: "confirmed" }));
r = track(await seller.post(`/api/orders/${order2?.id}/cancel`, { reason: "Customer changed mind" }));
check("cancel before pickup", r.data?.status === "cancelled", r.body);
kheer = (await seller.get(`/api/products/${kheerId}`)).data?.product;
check("cancel restocks 17 → 20", kheer?.stockQuantity === 20, kheer?.stockQuantity);
r = track(await seller.post(`/api/orders/${order2?.id}/status`, { to: "confirmed" }));
check("cancelled can't be re-confirmed", r.status === 409, r.body);

r = await seller.get("/api/orders/export", { raw: true });
check("orders csv export", r.status === 200 && r.text.includes(order1?.orderNumber ?? "??"), r.text?.slice(0, 200));

// Customers
r = track(await seller.get("/api/customers"));
check("customers list", r.status === 200 && r.data?.items?.length >= 2, r.data);
const ali = r.data?.items?.find((c) => c.name === "Ali Raza");
r = track(await seller.get(`/api/customers/${ali?.id}`));
check("customer detail", r.status === 200, r.body);
r = track(await seller.get("/api/customers?segment=new"));
check("segment filter", r.status === 200, r.body);
r = track(await seller.post(`/api/customers/${ali?.id}/block`, { blocked: true, reason: "Fake orders" }));
check("block customer", r.status === 200, r.body);
r = track(await seller.post("/api/orders", { customer: { name: "Ali R", phone: "+923215556667" }, items: [{ productId: kheerId, quantity: 1 }], shippingAddress: addr }));
check("blocked customer can't order", r.status === 422 && r.body?.code === "CUSTOMER_BLOCKED", r.body);
r = track(await seller.post(`/api/customers/${ali?.id}/block`, { blocked: false }));
check("unblock", r.status === 200, r.body);

// Archive a product used by an order
r = track(await seller.del(`/api/products/${suitId}`));
check("delete product in orders → archived", r.data?.archived === true, r.body);
r = track(await seller.get(`/api/orders/${order1?.id}`));
check("old order still shows archived product", r.data?.items?.[0]?.name === "Lawn Suit 3pc", r.data?.items?.[0]);
const img = r.data?.items?.[0]?.imageUrl ?? r.data?.items?.[0]?.image?.url;
if (img) {
  const imgRes = await new Client().get(img, { raw: true });
  check("old order image still served", imgRes.status === 200, imgRes.status);
}
r = track(await seller.post("/api/orders", { customer: { name: "Sara", phone: "0300 1231231" }, items: [{ productId: suitId, quantity: 1, variantSelection: [{ name: "Size", option: "S" }, { name: "Fabric", option: "Lawn" }] }], shippingAddress: addr, paymentMethod: "bank_transfer" }));
check("archived product can't be ordered", r.status === 422, r.body);
console.log("   archived order message:", r.body?.message);
r = track(await seller.get("/api/products"));
check("archived hidden from list", !r.data?.items?.some((p) => p.id === suitId), r.data?.items?.map((p) => p.name));

// ---------------------------------------------------------------------------
section("5. Admin impersonation");
// ---------------------------------------------------------------------------
const admin = new Client("admin", { "x-forwarded-for": ip() });
r = track(await admin.post("/api/auth/login", { emailOrPhone: "admin@karobar.shop", password: "Demo1234" }));
check("admin login", r.status === 200 && r.data?.redirectTo === "/admin", r.data);
r = await admin.get("/dashboard", { raw: true });
check("admin /dashboard → /admin", r.status >= 300 && r.status < 400 && /\/admin/.test(r.headers.get("location") ?? ""), r.headers.get("location"));
r = await admin.get("/api/products");
check("plain admin can't use seller API (403)", r.status === 403, r.status);

const demo = new Client("demo", { "x-forwarded-for": ip() });
r = await demo.post("/api/auth/login", { emailOrPhone: "demo@karobar.shop", password: "Demo1234" });
const demoId = (await demo.get("/api/me")).data?.user?.id;
r = await demo.post("/api/admin/impersonate", { sellerId: demoId });
check("seller can't impersonate (403)", r.status === 403, r.status);
r = await demo.get("/admin", { raw: true });
check("seller /admin → /dashboard", r.status >= 300 && r.status < 400 && /\/dashboard/.test(r.headers.get("location") ?? ""), r.headers.get("location"));

r = track(await admin.post("/api/admin/impersonate", { sellerId: demoId }));
check("admin impersonates demo", r.status === 200, r.body);
r = track(await admin.get("/api/me"));
check("me shows impersonating", Boolean(r.data?.impersonating), r.data);
r = track(await admin.post("/api/products", { name: "Admin Added Dupatta", price: 900, stockQuantity: 4 }));
check("admin creates product as seller", r.status === 201, r.body);
const dupId = r.data?.product?.id;
r = track(await admin.patch(`/api/products/${dupId}`, { price: 950 }));
check("admin edits product", r.status === 200, r.body);
r = track(await admin.post("/api/orders", { customer: { name: "Zara", phone: "0301 2223334" }, items: [{ productId: dupId, quantity: 1 }], shippingAddress: addr }));
check("admin creates order", r.status === 201, r.body);
const adminOrderId = r.data?.id;
r = track(await admin.patch(`/api/orders/${adminOrderId}`, { shippingFee: 150 }));
check("admin edits order", r.status === 200, r.body);
r = track(await admin.get(`/api/orders/${adminOrderId}/audit`));
check("audit actor is admin", r.data?.every?.((e) => e.actor?.type === "admin" || e.by?.type === "admin"), r.data);
r = track(await admin.post("/api/admin/impersonate/stop"));
check("stop impersonation", r.status === 200 && r.data?.redirectTo?.startsWith("/admin"), r.body);
r = track(await admin.get("/api/me"));
check("back to admin without re-login", r.data?.user?.role === "admin" && !r.data?.impersonating, r.data);

// ---------------------------------------------------------------------------
section("6. Isolation & leaks");
// ---------------------------------------------------------------------------
const other = demo; // demo seller must not see the new seller's records
for (const [label, path] of [
  ["product", `/api/products/${kheerId}`],
  ["order", `/api/orders/${order1?.id}`],
  ["order audit", `/api/orders/${order1?.id}/audit`],
  ["customer", `/api/customers/${ali?.id}`],
  ["category", `/api/categories/${catId}`],
]) {
  r = await other.get(path);
  check(`other seller GET ${label} → 404`, r.status === 404, r.status);
}
r = await other.patch(`/api/products/${kheerId}`, { price: 1 });
check("other seller PATCH product → 404", r.status === 404, r.status);
r = await other.post(`/api/orders/${order2?.id}/notes`, { text: "x" });
check("other seller note → 404", r.status === 404, r.status);
r = await other.post(`/api/customers/${ali?.id}/block`, { blocked: true, reason: "x" });
check("other seller block → 404", r.status === 404, r.status);
r = await other.post("/api/orders", { customer: { name: "X Y", phone: "0300 9999999" }, items: [{ productId: kheerId, quantity: 1 }], shippingAddress: addr });
check("other seller can't order someone else's product", r.status === 422 || r.status === 404, r.body);

const anon = new Client("anon", { "x-forwarded-for": ip() });
for (const path of ["/api/products", "/api/orders", "/api/customers", "/api/settings", "/api/categories"]) {
  r = await anon.get(path);
  check(`anon ${path} → 401`, r.status === 401, r.status);
}

const leaks = allBodies.flatMap((b, i) => leakedKeys(b, `#${i}`));
check("no _id/password/hash/encrypted keys in any response", leaks.length === 0, leaks.slice(0, 20));

// Rate limits
const rl = new Client("rl", { "x-forwarded-for": ip() });
const rlPhone = `0345${rnd()}`;
const codes = [];
for (let i = 0; i < 4; i++) codes.push((await rl.post("/api/auth/otp/request", { phone: rlPhone, purpose: "signup" })).status);
check("OTP per-phone limit (3 / 10 min) → 429 on 4th", codes[3] === 429, codes);
const logins = [];
for (let i = 0; i < 21; i++) logins.push((await rl.post("/api/auth/login", { emailOrPhone: "nobody@example.com", password: "x" })).status);
check("login limit → 429 after 20", logins[20] === 429, logins.slice(-3));

process.exit(summary() ? 1 : 0);
