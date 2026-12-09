import { describe, expect, it } from "vitest";

import * as categoriesRoute from "@/app/(backend)/api/categories/route";
import * as categoryRoute from "@/app/(backend)/api/categories/[id]/route";
import Category from "@/models/Category";
import Product from "@/models/Product";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

import { insertOrderFor, newCategory, newProduct } from "./products-helpers";

const list = (cookie: string) => callRoute(categoriesRoute.GET, makeRequest("/api/categories", { cookie }));
const create = (cookie: string, body: unknown) => callRoute(categoriesRoute.POST, makeRequest("/api/categories", { cookie, body }));
const patch = (cookie: string, id: string, body: unknown) =>
  callRoute(categoryRoute.PATCH, makeRequest(`/api/categories/${id}`, { method: "PATCH", cookie, body }), { id });
const remove = (cookie: string, id: string, moveTo?: string) =>
  callRoute(categoryRoute.DELETE, makeRequest(`/api/categories/${id}`, { method: "DELETE", cookie, searchParams: { moveTo } }), { id });

describe("categories", () => {
  it("creates, lists with product counts, renames", async () => {
    const seller = await createTestSeller();
    const created = await create(seller.cookie, { name: "Lawn Suits", description: "Summer" });
    expect(created.status).toBe(201);
    const cat = created.body.data.category;
    expect(cat).toMatchObject({ name: "Lawn Suits", slug: "lawn-suits", description: "Summer", productCount: 0 });

    await newProduct(seller.cookie, { categoryId: cat.id });
    await newProduct(seller.cookie, { categoryId: cat.id });
    const archived = await newProduct(seller.cookie, { categoryId: cat.id });
    await insertOrderFor(seller.user._id, archived.id);
    await callRoute((await import("@/app/(backend)/api/products/[id]/route")).DELETE, makeRequest(`/api/products/${archived.id}`, { method: "DELETE", cookie: seller.cookie }), { id: archived.id });

    const res = await list(seller.cookie);
    expect(res.body.data).toMatchObject({ total: 1, page: 1 });
    expect(res.body.data.items[0]).toMatchObject({ id: cat.id, productCount: 2 });

    const renamed = await patch(seller.cookie, cat.id, { name: "Lawn" });
    expect(renamed.body.data.category).toMatchObject({ name: "Lawn", slug: "lawn", productCount: 2 });
  });

  it("names are unique per seller (case-insensitive)", async () => {
    const a = await createTestSeller();
    const b = await createTestSeller();
    await newCategory(a.cookie, "Shoes");
    const dup = await create(a.cookie, { name: "  shoes " });
    expect(dup.status).toBe(409);
    expect(dup.body.errors.name).toBeDefined();
    expect((await create(b.cookie, { name: "Shoes" })).status).toBe(201);

    const bags = await newCategory(a.cookie, "Bags");
    expect((await patch(a.cookie, bags.id, { name: "SHOES" })).status).toBe(409);
    // Different names with the same slug get distinct slugs.
    const t1 = await newCategory(a.cookie, "T-Shirts");
    const t2 = await create(a.cookie, { name: "T Shirts" });
    expect(t2.status).toBe(201);
    expect(t2.body.data.category.slug).not.toBe((await Category.findById(t1.id).lean())!.slug);
    expect((await create(a.cookie, { name: "" })).status).toBe(400);
  });

  it("seller isolation", async () => {
    const a = await createTestSeller();
    const b = await createTestSeller();
    const cat = await newCategory(a.cookie, "Mine");
    expect((await callRoute(categoryRoute.GET, makeRequest(`/api/categories/${cat.id}`, { cookie: b.cookie }), { id: cat.id })).status).toBe(404);
    expect((await patch(b.cookie, cat.id, { name: "Stolen" })).status).toBe(404);
    expect((await remove(b.cookie, cat.id, "none")).status).toBe(404);
    expect((await list(b.cookie)).body.data.total).toBe(0);
    expect(await Category.exists({ _id: cat.id })).not.toBeNull();
  });

  it("delete: empty category goes; with products asks to move or uncategorise", async () => {
    const seller = await createTestSeller();
    const empty = await newCategory(seller.cookie, "Empty");
    expect((await remove(seller.cookie, empty.id)).body.data).toEqual({ id: empty.id, movedProducts: 0, movedTo: null });

    const from = await newCategory(seller.cookie, "Old");
    const to = await newCategory(seller.cookie, "New");
    const p1 = await newProduct(seller.cookie, { categoryId: from.id });
    const p2 = await newProduct(seller.cookie, { categoryId: from.id });

    const blocked = await remove(seller.cookie, from.id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe("CATEGORY_HAS_PRODUCTS");
    expect(blocked.body.message).toContain("2 products");

    expect((await remove(seller.cookie, from.id, from.id)).status).toBe(400);
    const other = await createTestSeller();
    const foreign = await newCategory(other.cookie, "Foreign");
    expect((await remove(seller.cookie, from.id, foreign.id)).status).toBe(400);

    const moved = await remove(seller.cookie, from.id, to.id);
    expect(moved.body.data).toEqual({ id: from.id, movedProducts: 2, movedTo: to.id });
    for (const id of [p1.id, p2.id]) expect((await Product.findById(id).lean())!.categoryId!.toString()).toBe(to.id);

    const uncategorised = await remove(seller.cookie, to.id, "none");
    expect(uncategorised.body.data).toMatchObject({ movedProducts: 2, movedTo: null });
    for (const id of [p1.id, p2.id]) expect((await Product.findById(id).lean())!.categoryId).toBeNull();
    expect(await Category.countDocuments({ sellerId: seller.user._id })).toBe(0);
  });
});
