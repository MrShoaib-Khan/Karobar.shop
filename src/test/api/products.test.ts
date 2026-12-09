import { describe, expect, it } from "vitest";

import * as productRoute from "@/app/(backend)/api/products/[id]/route";
import * as statsRoute from "@/app/(backend)/api/products/stats/route";
import * as exportRoute from "@/app/(backend)/api/products/export/route";
import Product, { MAX_PRODUCT_IMAGES, PRODUCT_STATUSES } from "@/models/Product";
import { PRODUCT_MAX_IMAGES, PRODUCT_STATUS_VALUES } from "@/validators/products";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

import { createProductVia, insertOrderFor, listVia, newCategory, newProduct } from "./products-helpers";

const getP = (cookie: string, id: string) => callRoute(productRoute.GET, makeRequest(`/api/products/${id}`, { cookie }), { id });
const patchP = (cookie: string, id: string, body: unknown) =>
  callRoute(productRoute.PATCH, makeRequest(`/api/products/${id}`, { method: "PATCH", cookie, body }), { id });
const deleteP = (cookie: string, id: string) => callRoute(productRoute.DELETE, makeRequest(`/api/products/${id}`, { method: "DELETE", cookie }), { id });

describe("products CRUD", () => {
  it("client-side constants match the model", () => {
    expect([...PRODUCT_STATUS_VALUES]).toEqual([...PRODUCT_STATUSES]);
    expect(PRODUCT_MAX_IMAGES).toBe(MAX_PRODUCT_IMAGES);
  });

  it("creates with the full payload shape and reads it back", async () => {
    const seller = await createTestSeller();
    const cat = await newCategory(seller.cookie, "Lawn");
    const res = await createProductVia(seller.cookie, {
      name: "Lawn Suit 3-Piece",
      description: "Printed lawn",
      price: 4500,
      salePrice: 3999,
      categoryId: cat.id,
      variants: [{ name: "Size", options: ["S", "M", "L"], priceModifier: 200 }],
      stockQuantity: 12,
      lowStockThreshold: 3,
      weightGrams: 650,
      dimensions: { lengthCm: 30, widthCm: 20, heightCm: 5 },
    });
    expect(res.status).toBe(201);
    const p = res.body.data.product;
    expect(p).toMatchObject({
      name: "Lawn Suit 3-Piece",
      slug: "lawn-suit-3-piece",
      description: "Printed lawn",
      price: 4500,
      salePrice: 3999,
      effectivePrice: 3999,
      currency: "PKR",
      images: [],
      categoryId: cat.id,
      categoryName: "Lawn",
      variants: [{ name: "Size", options: ["S", "M", "L"], priceModifier: 200 }],
      stockQuantity: 12,
      lowStockThreshold: 3,
      isLowStock: false,
      status: "active",
      weightGrams: 650,
      dimensions: { lengthCm: 30, widthCm: 20, heightCm: 5 },
    });
    expect(p.id).toMatch(/^[0-9a-f]{24}$/);
    expect(p._id).toBeUndefined();
    expect(p.sku).toBe("LAW-0001");
    expect(new Date(p.createdAt).toISOString()).toBe(p.createdAt);

    const got = await getP(seller.cookie, p.id);
    expect(got.status).toBe(200);
    expect(got.body.data.product).toEqual(p);
  });

  it("accepts the onboarding wizard's minimal payload", async () => {
    const seller = await createTestSeller();
    const res = await createProductVia(seller.cookie, { name: "Chunri Dupatta", price: 1200, stockQuantity: 4, status: "active" });
    expect(res.status).toBe(201);
    expect(res.body.data.product).toMatchObject({ name: "Chunri Dupatta", price: 1200, stockQuantity: 4, status: "active", lowStockThreshold: 5, isLowStock: true });
  });

  it("validates sale price, variants and numbers", async () => {
    const seller = await createTestSeller();
    const sale = await createProductVia(seller.cookie, { name: "Shoes", price: 1000, salePrice: 1000 });
    expect(sale.status).toBe(400);
    expect(sale.body.errors.salePrice).toBeDefined();

    const badVariant = await createProductVia(seller.cookie, { name: "Shoes", price: 1000, variants: [{ name: "Size", options: [] }] });
    expect(badVariant.status).toBe(400);
    expect(Object.keys(badVariant.body.errors)).toContain("variants.0.options");

    const dupOptions = await createProductVia(seller.cookie, { name: "Shoes", price: 1000, variants: [{ name: "Size", options: ["M", "m"] }] });
    expect(dupOptions.status).toBe(400);

    const extraKey = await createProductVia(seller.cookie, { name: "Shoes", price: 1000, variants: [{ name: "Size", options: ["M"], color: "x" }] });
    expect(extraKey.status).toBe(400);

    const float = await createProductVia(seller.cookie, { name: "Shoes", price: 99.5 });
    expect(float.status).toBe(400);
    expect(float.body.errors.price).toBeDefined();

    const negative = await createProductVia(seller.cookie, { name: "Shoes", price: 100, stockQuantity: -1 });
    expect(negative.status).toBe(400);

    const noName = await createProductVia(seller.cookie, { price: 100 });
    expect(noName.status).toBe(400);
    expect(noName.body.errors.name).toBeDefined();

    // PATCH: sale price is checked against the stored price.
    const p = await newProduct(seller.cookie, { price: 2000 });
    const patch = await patchP(seller.cookie, p.id, { salePrice: 2500 });
    expect(patch.status).toBe(400);
    expect(patch.body.errors.salePrice).toBeDefined();
    const lowerPrice = await newProduct(seller.cookie, { name: "Bag", price: 2000, salePrice: 1500 });
    expect((await patchP(seller.cookie, lowerPrice.id, { price: 1500 })).status).toBe(400);
    expect((await patchP(seller.cookie, lowerPrice.id, { price: 1800 })).status).toBe(200);
  });

  it("updates fields and keeps the API shape", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie);
    const res = await patchP(seller.cookie, p.id, {
      name: "Lawn Suit (New)",
      salePrice: 4000,
      variants: [{ name: "Color", options: ["Red", "Blue"], priceModifier: 0 }],
      weightGrams: 700,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.product).toMatchObject({ name: "Lawn Suit (New)", salePrice: 4000, effectivePrice: 4000, weightGrams: 700 });
    expect(res.body.data.product.variants).toHaveLength(1);

    const cleared = await patchP(seller.cookie, p.id, { salePrice: null, categoryId: null, description: null });
    expect(cleared.body.data.product).toMatchObject({ salePrice: null, effectivePrice: 4500, categoryId: null, description: "" });

    const audit = await Product.findById(p.id).select("+auditLog").lean();
    expect(audit!.auditLog.map((a) => a.action)).toEqual(["product.created", "product.updated", "product.updated"]);
  });

  it("rejects an unknown category and unknown fields", async () => {
    const seller = await createTestSeller();
    const other = await createTestSeller();
    const foreignCat = await newCategory(other.cookie, "Theirs");
    const res = await createProductVia(seller.cookie, { name: "Shoes", price: 100, categoryId: foreignCat.id });
    expect(res.status).toBe(400);
    expect(res.body.errors.categoryId).toBeDefined();
    const unknown = await createProductVia(seller.cookie, { name: "Shoes", price: 100, sellerId: other.user._id.toString() });
    expect(unknown.status).toBe(400);
  });
});

describe("seller isolation", () => {
  it("seller B can't read, update, delete or list seller A's product", async () => {
    const a = await createTestSeller();
    const b = await createTestSeller();
    const p = await newProduct(a.cookie);

    expect((await getP(b.cookie, p.id)).status).toBe(404);
    expect((await patchP(b.cookie, p.id, { price: 1 })).status).toBe(404);
    expect((await deleteP(b.cookie, p.id)).status).toBe(404);
    const list = await listVia(b.cookie);
    expect(list.body.data.total).toBe(0);
    expect((await Product.findById(p.id).lean())!.price).toBe(4500);
  });

  it("requires a session", async () => {
    expect((await listVia("")).status).toBe(401);
    expect((await getP("", "507f1f77bcf86cd799439011")).status).toBe(401);
  });

  it("invalid ids are 404", async () => {
    const a = await createTestSeller();
    expect((await getP(a.cookie, "nope")).status).toBe(404);
  });
});

describe("status auto-toggle", () => {
  it("0 stock → out_of_stock, restock → active, drafts stay drafts", async () => {
    const seller = await createTestSeller();
    const zero = await newProduct(seller.cookie, { stockQuantity: 0 });
    expect(zero.status).toBe("out_of_stock");

    const restocked = await patchP(seller.cookie, zero.id, { stockQuantity: 5 });
    expect(restocked.body.data.product.status).toBe("active");

    const emptied = await patchP(seller.cookie, zero.id, { stockQuantity: 0 });
    expect(emptied.body.data.product.status).toBe("out_of_stock");

    // Asking for "active" with no stock still shows out of stock.
    const forced = await patchP(seller.cookie, zero.id, { status: "active" });
    expect(forced.body.data.product.status).toBe("out_of_stock");

    const draft = await newProduct(seller.cookie, { name: "Draft", stockQuantity: 0, status: "draft" });
    expect(draft.status).toBe("draft");
    const draftRestock = await patchP(seller.cookie, draft.id, { stockQuantity: 9 });
    expect(draftRestock.body.data.product.status).toBe("draft");
    const publish = await patchP(seller.cookie, draft.id, { status: "active" });
    expect(publish.body.data.product.status).toBe("active");
  });
});

describe("SKU and slug uniqueness", () => {
  it("generates unique slugs and SKUs per seller; duplicate SKU → 409", async () => {
    const a = await createTestSeller();
    const b = await createTestSeller();
    const p1 = await newProduct(a.cookie, { name: "Kurta" });
    const p2 = await newProduct(a.cookie, { name: "Kurta" });
    const p3 = await newProduct(b.cookie, { name: "Kurta" });
    expect([p1.slug, p2.slug, p3.slug]).toEqual(["kurta", "kurta-2", "kurta"]);
    expect(p1.sku).not.toBe(p2.sku);

    const custom = await newProduct(a.cookie, { name: "Mug", sku: "mug-01" });
    expect(custom.sku).toBe("MUG-01");
    const dup = await createProductVia(a.cookie, { name: "Cup", price: 100, sku: "MUG-01" });
    expect(dup.status).toBe(409);
    expect(dup.body.errors.sku).toBeDefined();
    // Another seller may use the same SKU.
    expect((await createProductVia(b.cookie, { name: "Cup", price: 100, sku: "MUG-01" })).status).toBe(201);

    const patchDup = await patchP(a.cookie, p1.id, { sku: "MUG-01" });
    expect(patchDup.status).toBe(409);
    // Empty SKU on update → a fresh generated one.
    const regenerated = await patchP(a.cookie, custom.id, { sku: "" });
    expect(regenerated.body.data.product.sku).toMatch(/^MUG-\d{4}$/);

    const urdu = await newProduct(a.cookie, { name: "لان سوٹ" });
    expect(urdu.slug).toMatch(/^product-/);
    expect(urdu.sku).toMatch(/^PRD-\d{4}$/);
  });
});

describe("delete", () => {
  it("hard-deletes a product with no orders", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie);
    const res = await deleteP(seller.cookie, p.id);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: p.id, archived: false });
    expect(await Product.findById(p.id)).toBeNull();
  });

  it("archives a product that appears in an order", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie, { sku: "KEEP-1" });
    await insertOrderFor(seller.user._id, p.id);
    const res = await deleteP(seller.cookie, p.id);
    expect(res.body.data).toEqual({ id: p.id, archived: true });

    const doc = await Product.findById(p.id).lean();
    expect(doc!.archivedAt).toBeInstanceOf(Date);
    expect(doc!.status).toBe("draft");
    expect((await getP(seller.cookie, p.id)).status).toBe(404);
    expect((await listVia(seller.cookie)).body.data.total).toBe(0);
    // SKU and slug are free again.
    const again = await newProduct(seller.cookie, { sku: "KEEP-1" });
    expect(again.slug).toBe("lawn-suit");
  });
});

describe("list filters, search, sort and pagination", () => {
  it("filters and paginates", async () => {
    const seller = await createTestSeller();
    const other = await createTestSeller();
    await newProduct(other.cookie, { name: "Foreign Lawn" });
    const shoes = await newCategory(seller.cookie, "Shoes");
    await newProduct(seller.cookie, { name: "Red Sneakers", price: 3000, stockQuantity: 2, categoryId: shoes.id, sku: "SNK-RED" });
    await newProduct(seller.cookie, { name: "Blue Sneakers", price: 3200, stockQuantity: 50, categoryId: shoes.id });
    await newProduct(seller.cookie, { name: "Lawn Suit", price: 4500, stockQuantity: 0 });
    await newProduct(seller.cookie, { name: "Draft Shawl", price: 2500, stockQuantity: 8, status: "draft" });
    for (let i = 0; i < 3; i++) await newProduct(seller.cookie, { name: `Bangle ${i}`, price: 500 + i, stockQuantity: 20 });

    const all = await listVia(seller.cookie);
    expect(all.body.data).toMatchObject({ total: 7, page: 1, limit: 20 });
    expect(all.body.data.items[0].name).toBe("Bangle 2"); // newest first

    const names = async (q: Record<string, string | number>) => (await listVia(seller.cookie, q)).body.data.items.map((p: { name: string }) => p.name);
    expect(await names({ search: "sneak" })).toEqual(["Blue Sneakers", "Red Sneakers"]);
    expect(await names({ search: "snk-red" })).toEqual(["Red Sneakers"]);
    expect(await names({ search: "(" })).toEqual([]);
    expect(await names({ status: "out_of_stock" })).toEqual(["Lawn Suit"]);
    expect(await names({ status: "draft" })).toEqual(["Draft Shawl"]);
    expect(await names({ categoryId: shoes.id, sort: "price_asc" })).toEqual(["Red Sneakers", "Blue Sneakers"]);
    expect((await names({ categoryId: "none" })).length).toBe(5);
    expect(await names({ lowStock: 1 })).toEqual(["Red Sneakers"]);
    expect(await names({ status: "active", search: "lawn" })).toEqual([]);
    expect((await names({ sort: "name_asc" }))[0]).toBe("Bangle 0");
    expect((await names({ sort: "price_desc" }))[0]).toBe("Lawn Suit");

    const page2 = await listVia(seller.cookie, { limit: 3, page: 2, sort: "oldest" });
    expect(page2.body.data).toMatchObject({ total: 7, page: 2, limit: 3, totalPages: 3 });
    expect(page2.body.data.items.map((p: { name: string }) => p.name)).toEqual(["Draft Shawl", "Bangle 0", "Bangle 1"]);

    expect((await listVia(seller.cookie, { status: "bogus" })).status).toBe(400);
    expect((await listVia(seller.cookie, { sort: "bogus" })).status).toBe(400);

    const stats = await callRoute(statsRoute.GET, makeRequest("/api/products/stats", { cookie: seller.cookie }));
    expect(stats.body.data).toEqual({ total: 7, active: 5, draft: 1, outOfStock: 1, lowStock: 1 });
  });

  it("exports CSV with formula-safe cells", async () => {
    const seller = await createTestSeller();
    await newProduct(seller.cookie, { name: "=HYPERLINK(1)", sku: "X-1" });
    const res = await callRoute(exportRoute.GET, makeRequest("/api/products/export", { cookie: seller.cookie }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const text = res.body as string;
    expect(text.split("\n")[0]).toContain("name,description,price,sale_price,stock,low_stock_threshold,category,sku,weight_grams,status");
    expect(text).toContain("'=HYPERLINK(1)");
  });
});
