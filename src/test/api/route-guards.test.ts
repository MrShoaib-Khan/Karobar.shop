/**
 * Walks every route file under src/app/(backend)/api/ and checks the guards:
 *  - every handler of a route that calls `requireSeller` answers 401 without a session cookie;
 *  - every `[id]` route answers 404 when another seller passes ids they don't own, and the owner's
 *    data is unchanged afterwards;
 *  - a plain seller gets 403 from every admin route.
 * A new route file is picked up automatically; a new `[id]` route must be added to ID_BODIES.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { saveFile } from "@/lib/storage";
import { Category } from "@/models/Category";
import { Customer } from "@/models/Customer";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

const API_DIR = path.resolve(__dirname, "../../app/(backend)/api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type Method = (typeof METHODS)[number];

interface RouteFile {
  /** e.g. "products/[id]/images" */
  route: string;
  file: string;
  source: string;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    return e.name === "route.ts" ? [full] : [];
  });
}

const ROUTES: RouteFile[] = walk(API_DIR)
  .map((file) => ({ file, route: path.relative(API_DIR, path.dirname(file)).split(path.sep).join("/"), source: readFileSync(file, "utf8") }))
  .sort((a, b) => a.route.localeCompare(b.route));

const sellerRoutes = ROUTES.filter((r) => /\brequireSeller\(/.test(r.source));
const adminRoutes = ROUTES.filter((r) => /\brequireAdmin\(/.test(r.source));

type Handler = Parameters<typeof callRoute>[0];
async function handlers(r: RouteFile): Promise<[Method, Handler][]> {
  const mod = (await import(/* @vite-ignore */ r.file)) as Partial<Record<Method, Handler>>;
  return METHODS.filter((m) => typeof mod[m] === "function").map((m) => [m, mod[m]!]);
}

/** URL path and params for a route, with placeholder ids. */
function urlFor(route: string, ids: Record<string, string>) {
  const params: Record<string, string> = {};
  const url =
    "/api/" +
    route.replace(/\[(\w+)\]/g, (_, name: string) => {
      params[name] = ids[name] ?? ids.id;
      return params[name];
    });
  return { url, params };
}

function pngForm() {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const form = new FormData();
  form.append("file", new File([png], "x.png", { type: "image/png" }));
  return form;
}

/** A valid request body for each `[id]` route + method, so a 404 can't hide behind a 400. */
const ID_BODIES: Record<string, Partial<Record<Method, () => { body?: unknown; formData?: FormData }>>> = {
  "categories/[id]": { GET: () => ({}), PATCH: () => ({ body: { name: "Renamed" } }), DELETE: () => ({}) },
  "customers/[id]": { GET: () => ({}), PATCH: () => ({ body: { name: "Hacked Name" } }) },
  "customers/[id]/block": { POST: () => ({ body: { blocked: true, reason: "nope" } }) },
  "orders/[id]": { GET: () => ({}), PATCH: () => ({ body: { shippingFee: 1 } }) },
  "orders/[id]/audit": { GET: () => ({}) },
  "orders/[id]/cancel": { POST: () => ({ body: {} }) },
  "orders/[id]/notes": { GET: () => ({}), POST: () => ({ body: { text: "hi" } }) },
  "orders/[id]/status": { POST: () => ({ body: { to: "confirmed" } }) },
  "products/[id]": { GET: () => ({}), PATCH: () => ({ body: { price: 1 } }), DELETE: () => ({}) },
  "products/[id]/images": { POST: () => ({ formData: pngForm() }), PATCH: () => ({ body: { imageIds: [] } }) },
  "products/[id]/images/[imageId]": { DELETE: () => ({}) },
  "products/[id]/stock": { POST: () => ({ body: { mode: "set", quantity: 0 } }) },
  // Not seller-owned ids: files are served by visibility, invites by token.
};

describe("route guards", () => {
  it("found the seller routes", () => {
    expect(sellerRoutes.length).toBeGreaterThan(25);
    expect(sellerRoutes.map((r) => r.route)).toContain("orders/[id]/status");
  });

  it("every requireSeller route answers 401 without a cookie", async () => {
    const failures: string[] = [];
    const fakeId = "64b000000000000000000001";
    for (const r of sellerRoutes) {
      for (const [method, handler] of await handlers(r)) {
        const { url, params } = urlFor(r.route, { id: fakeId, imageId: fakeId });
        const res = await callRoute(handler, makeRequest(url, { method, ...(method === "GET" || method === "DELETE" ? {} : { body: {} }) }), params);
        if (res.status !== 401) failures.push(`${method} ${url} → ${res.status}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("every requireSeller route answers 401 for a forged or expired cookie", async () => {
    const failures: string[] = [];
    const forged = "auth_token=eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiI2NGIwMDAwMDAwMDAwMDAwMDAwMDAwMDEiLCJyb2xlIjoic2VsbGVyIn0.bad";
    for (const r of sellerRoutes.filter((x) => !x.route.includes("["))) {
      for (const [method, handler] of await handlers(r)) {
        const res = await callRoute(handler, makeRequest(`/api/${r.route}`, { method, cookie: forged }));
        if (res.status !== 401) failures.push(`${method} /api/${r.route} → ${res.status}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("another seller's ids → 404 on every [id] route, and nothing changes", async () => {
    const owner = await createTestSeller();
    const intruder = await createTestSeller();
    const sellerId = owner.user._id;
    const product = await makeProduct(sellerId, { name: "Owner's shawl", stockQuantity: 7 });
    const img = await saveFile(Buffer.from("x"), { filename: "a.png", contentType: "image/png", sellerId, visibility: "public" });
    await Product.updateOne({ _id: product._id }, { $push: { images: img.id } });
    const category = await Category.create({ sellerId, name: "Owner cat", slug: "owner-cat" });
    const order = await createOrder(sellerId, orderInput([{ productId: product._id.toString(), quantity: 1 }]), sellerActor(sellerId));
    const customer = await Customer.findOne({ sellerId }).lean();

    const idFor = (route: string) => {
      const first = route.split("/")[0];
      const map: Record<string, string> = { products: product._id.toString(), orders: order.id, customers: customer!._id.toString(), categories: category._id.toString() };
      return { id: map[first], imageId: img.id.toString() };
    };

    const failures: string[] = [];
    const missing: string[] = [];
    for (const r of sellerRoutes.filter((x) => x.route.includes("["))) {
      for (const [method, handler] of await handlers(r)) {
        const make = ID_BODIES[r.route]?.[method];
        if (!make) {
          missing.push(`${method} ${r.route}`);
          continue;
        }
        const { url, params } = urlFor(r.route, idFor(r.route));
        const res = await callRoute(handler, makeRequest(url, { method, cookie: intruder.cookie, ...make() }), params);
        if (res.status !== 404) failures.push(`${method} ${url} → ${res.status} ${JSON.stringify(res.body).slice(0, 120)}`);
      }
    }
    expect(missing, "add a valid body for these [id] routes to ID_BODIES").toEqual([]);
    expect(failures).toEqual([]);

    const p = await Product.findById(product._id).lean();
    expect(p).toMatchObject({ name: "Owner's shawl", stockQuantity: 6, price: 3000 });
    expect(p!.images).toHaveLength(1);
    expect(await Category.findById(category._id).lean()).toMatchObject({ name: "Owner cat" });
    const o = await Order.findById(order.id).lean();
    expect(o).toMatchObject({ status: "pending", shippingFee: 0 });
    expect(o!.notes).toHaveLength(0);
    const c = await Customer.findById(customer!._id).lean();
    expect(c!.isBlocked).toBe(false);
  });

  it("no GET response leaks _id, passwords, hashes or encrypted fields", async () => {
    const owner = await createTestSeller();
    const sellerId = owner.user._id;
    const product = await makeProduct(sellerId, { name: "Leak check", stockQuantity: 3 });
    const order = await createOrder(sellerId, orderInput([{ productId: product._id.toString(), quantity: 1 }], { note: "first" }), sellerActor(sellerId));
    const customer = await Customer.findOne({ sellerId }).lean();
    const category = await Category.create({ sellerId, name: "Leak cat", slug: "leak-cat" });
    const ids = { products: product._id.toString(), orders: order.id, customers: customer!._id.toString(), categories: category._id.toString() };

    const BAD = /^(_id|__v|password|.*[hH]ash|encrypted.*|.*Encrypted|iv|authTag|publicToken)$/;
    const leaks = (v: unknown, at: string, out: string[]) => {
      if (Array.isArray(v)) v.forEach((x, i) => leaks(x, `${at}[${i}]`, out));
      else if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v)) {
          if (BAD.test(k)) out.push(`${at}.${k}`);
          leaks(x, `${at}.${k}`, out);
        }
      return out;
    };

    const found: string[] = [];
    let checked = 0;
    for (const r of [...sellerRoutes, ROUTES.find((x) => x.route === "me")!]) {
      const mod = (await import(/* @vite-ignore */ r.file)) as { GET?: Handler };
      if (!mod.GET || r.route.includes("[imageId]")) continue;
      const { url, params } = urlFor(r.route, { id: ids[r.route.split("/")[0] as keyof typeof ids] ?? "" });
      const res = await callRoute(mod.GET, makeRequest(url, { cookie: owner.cookie }), params);
      if (res.status !== 200) continue;
      checked++;
      if (typeof res.body === "string") {
        if (/\b(_id|password|phoneHash|publicToken)\b/.test(res.body.split("\n")[0])) found.push(`${url}: CSV header`);
      } else leaks(res.body, url, found);
    }
    expect(checked).toBeGreaterThan(15);
    expect(found).toEqual([]);
  });

  it("a seller gets 403 from every admin route", async () => {
    const seller = await createTestSeller();
    const failures: string[] = [];
    for (const r of adminRoutes) {
      for (const [method, handler] of await handlers(r)) {
        const res = await callRoute(handler, makeRequest(`/api/${r.route}`, { method, cookie: seller.cookie, body: { sellerId: seller.user._id.toString() } }));
        if (res.status !== 403) failures.push(`${method} /api/${r.route} → ${res.status}`);
      }
    }
    expect(adminRoutes.length).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });
});
