import { describe, expect, it } from "vitest";

import * as productRoute from "@/app/(backend)/api/products/[id]/route";
import * as imagesRoute from "@/app/(backend)/api/products/[id]/images/route";
import * as imageRoute from "@/app/(backend)/api/products/[id]/images/[imageId]/route";
import * as stockRoute from "@/app/(backend)/api/products/[id]/stock/route";
import { getFile } from "@/lib/storage";
import Notification from "@/models/Notification";
import Product from "@/models/Product";
import User from "@/models/User";
import { checkStockAlert } from "@/services/products";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

import { PNG, insertOrderFor, newProduct, pngFile } from "./products-helpers";

const stock = (cookie: string, id: string, body: unknown) =>
  callRoute(stockRoute.POST, makeRequest(`/api/products/${id}/stock`, { cookie, body }), { id });

function upload(cookie: string, id: string, files: File[], field = "file") {
  const form = new FormData();
  for (const f of files) form.append(field, f);
  return callRoute(imagesRoute.POST, makeRequest(`/api/products/${id}/images`, { cookie, formData: form, method: "POST" }), { id });
}

const removeImage = (cookie: string, id: string, imageId: string) =>
  callRoute(imageRoute.DELETE, makeRequest(`/api/products/${id}/images/${imageId}`, { cookie, method: "DELETE" }), { id, imageId });

const reorder = (cookie: string, id: string, imageIds: string[]) =>
  callRoute(imagesRoute.PATCH, makeRequest(`/api/products/${id}/images`, { cookie, method: "PATCH", body: { imageIds } }), { id });

describe("stock adjust", () => {
  it("set / add / remove with audit entries and status toggle", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie, { stockQuantity: 10 });

    const added = await stock(seller.cookie, p.id, { mode: "add", quantity: 5, reason: "New stock arrived" });
    expect(added.status).toBe(200);
    expect(added.body.data.product.stockQuantity).toBe(15);

    const removed = await stock(seller.cookie, p.id, { mode: "remove", quantity: 15, reason: "Damaged" });
    expect(removed.body.data.product).toMatchObject({ stockQuantity: 0, status: "out_of_stock" });

    const tooMany = await stock(seller.cookie, p.id, { mode: "remove", quantity: 1 });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.code).toBe("INSUFFICIENT_STOCK");

    const set = await stock(seller.cookie, p.id, { mode: "set", quantity: 7 });
    expect(set.body.data.product).toMatchObject({ stockQuantity: 7, status: "active" });

    expect((await stock(seller.cookie, p.id, { mode: "add", quantity: 0 })).status).toBe(400);
    expect((await stock(seller.cookie, p.id, { mode: "add", quantity: 1.5 })).status).toBe(400);
    expect((await stock(seller.cookie, p.id, { mode: "boost", quantity: 1 })).status).toBe(400);

    const doc = await Product.findById(p.id).select("+auditLog").lean();
    const stockEntries = doc!.auditLog.filter((a) => a.action.startsWith("stock."));
    expect(stockEntries.map((a) => [a.action, a.changes?.stockQuantity, a.note])).toEqual([
      ["stock.add", { from: 10, to: 15 }, "New stock arrived"],
      ["stock.remove", { from: 15, to: 0 }, "Damaged"],
      ["stock.set", { from: 0, to: 7 }, undefined],
    ]);
    expect(stockEntries[0].actor).toMatchObject({ type: "seller", id: seller.user._id });
  });

  it("another seller can't adjust stock", async () => {
    const a = await createTestSeller();
    const b = await createTestSeller();
    const p = await newProduct(a.cookie);
    expect((await stock(b.cookie, p.id, { mode: "set", quantity: 0 })).status).toBe(404);
    expect((await Product.findById(p.id).lean())!.stockQuantity).toBe(10);
  });

  it("low-stock notifications are not duplicated while stock stays low", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie, { stockQuantity: 20, lowStockThreshold: 5 });
    const notes = () => Notification.find({ sellerId: seller.user._id }).sort({ createdAt: 1, _id: 1 }).lean();

    await stock(seller.cookie, p.id, { mode: "remove", quantity: 10 }); // 10: fine
    expect(await notes()).toHaveLength(0);

    await stock(seller.cookie, p.id, { mode: "set", quantity: 5 }); // at threshold → low
    await stock(seller.cookie, p.id, { mode: "remove", quantity: 2 }); // still low
    await stock(seller.cookie, p.id, { mode: "add", quantity: 1 }); // still low
    let list = await notes();
    expect(list.map((n) => n.type)).toEqual(["low_stock"]);
    expect(list[0]).toMatchObject({ severity: "warning", data: { productId: p.id, stockQuantity: 5 } });

    await stock(seller.cookie, p.id, { mode: "set", quantity: 0 }); // worse → out of stock
    await stock(seller.cookie, p.id, { mode: "set", quantity: 2 }); // better, still low: silent
    list = await notes();
    expect(list.map((n) => n.type)).toEqual(["low_stock", "out_of_stock"]);

    await stock(seller.cookie, p.id, { mode: "set", quantity: 30 }); // recovered
    await stock(seller.cookie, p.id, { mode: "set", quantity: 4 }); // low again → new alert
    list = await notes();
    expect(list.map((n) => n.type)).toEqual(["low_stock", "out_of_stock", "low_stock"]);

    // Concurrent checks still produce a single alert.
    await stock(seller.cookie, p.id, { mode: "set", quantity: 50 });
    await Product.updateOne({ _id: p.id }, { $set: { stockQuantity: 1 } });
    await Promise.all([checkStockAlert(p.id), checkStockAlert(p.id), checkStockAlert(p.id)]);
    expect((await notes()).length).toBe(4);
  });

  it("PATCH stock changes alert too, and sellers can switch alerts off", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie, { stockQuantity: 20 });
    await callRoute(productRoute.PATCH, makeRequest(`/api/products/${p.id}`, { method: "PATCH", cookie: seller.cookie, body: { stockQuantity: 0 } }), { id: p.id });
    expect(await Notification.countDocuments({ sellerId: seller.user._id, type: "out_of_stock" })).toBe(1);

    const quiet = await createTestSeller();
    await User.updateOne({ _id: quiet.user._id }, { $set: { "settings.lowStockAlerts": false } });
    const q = await newProduct(quiet.cookie, { stockQuantity: 20 });
    await stock(quiet.cookie, q.id, { mode: "set", quantity: 1 });
    expect(await Notification.countDocuments({ sellerId: quiet.user._id })).toBe(0);
  });
});

describe("product images", () => {
  it("uploads up to 5, reorders, deletes (GridFS cleaned)", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie);

    const first = await upload(seller.cookie, p.id, [pngFile("a.png"), pngFile("b.png")], "files");
    expect(first.status).toBe(201);
    const images = first.body.data.product.images as { id: string; url: string }[];
    expect(images).toHaveLength(2);
    expect(images[0].url).toBe(`/api/files/${images[0].id}`);
    const stored = await getFile(images[0].id);
    expect(stored).toMatchObject({ contentType: "image/png", visibility: "public", sellerId: seller.user._id.toString() });

    const more = await upload(seller.cookie, p.id, [pngFile("c.png"), pngFile("d.png"), pngFile("e.png")], "files");
    expect(more.body.data.product.images).toHaveLength(5);
    const sixth = await upload(seller.cookie, p.id, [pngFile("f.png")]);
    expect(sixth.status).toBe(400);
    expect(sixth.body.code).toBe("MAX_IMAGES");

    const ids = (more.body.data.product.images as { id: string }[]).map((i) => i.id);
    const reordered = await reorder(seller.cookie, p.id, [...ids].reverse());
    expect(reordered.body.data.product.images.map((i: { id: string }) => i.id)).toEqual([...ids].reverse());
    expect((await reorder(seller.cookie, p.id, ids.slice(1))).status).toBe(400);

    const removed = await removeImage(seller.cookie, p.id, ids[0]);
    expect(removed.status).toBe(200);
    expect(removed.body.data.product.images).toHaveLength(4);
    expect(await getFile(ids[0])).toBeNull();
    expect((await removeImage(seller.cookie, p.id, ids[0])).status).toBe(404);

    // Hard delete removes every stored file.
    await callRoute(productRoute.DELETE, makeRequest(`/api/products/${p.id}`, { method: "DELETE", cookie: seller.cookie }), { id: p.id });
    for (const id of ids) expect(await getFile(id)).toBeNull();
  });

  it("rejects wrong types, fake images and large files", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie);
    const gif = await upload(seller.cookie, p.id, [new File([new TextEncoder().encode("GIF89a....")], "a.gif", { type: "image/gif" })]);
    expect(gif.status).toBe(400);
    expect(gif.body.code).toBe("INVALID_IMAGE_TYPE");

    const fake = await upload(seller.cookie, p.id, [new File([new TextEncoder().encode("not really a png")], "a.png", { type: "image/png" })]);
    expect(fake.status).toBe(400);
    expect(fake.body.code).toBe("INVALID_IMAGE_TYPE");

    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    const large = await upload(seller.cookie, p.id, [pngFile("big.png", big)]);
    expect(large.status).toBe(400);
    expect(large.body.code).toBe("IMAGE_TOO_LARGE");

    const none = await upload(seller.cookie, p.id, []);
    expect(none.status).toBe(400);
    expect((await Product.findById(p.id).lean())!.images).toHaveLength(0);
  });

  it("isolation: another seller can't add or remove photos", async () => {
    const a = await createTestSeller();
    const b = await createTestSeller();
    const p = await newProduct(a.cookie);
    expect((await upload(b.cookie, p.id, [pngFile()])).status).toBe(404);
    const up = await upload(a.cookie, p.id, [pngFile()]);
    const imageId = up.body.data.product.images[0].id;
    expect((await removeImage(b.cookie, p.id, imageId)).status).toBe(404);
    expect(await getFile(imageId)).not.toBeNull();
  });

  it("archiving keeps photos that orders show", async () => {
    const seller = await createTestSeller();
    const p = await newProduct(seller.cookie);
    const up = await upload(seller.cookie, p.id, [pngFile()]);
    const imageId = up.body.data.product.images[0].id;
    await insertOrderFor(seller.user._id, p.id, imageId);
    const del = await callRoute(productRoute.DELETE, makeRequest(`/api/products/${p.id}`, { method: "DELETE", cookie: seller.cookie }), { id: p.id });
    expect(del.body.data.archived).toBe(true);
    expect(await getFile(imageId)).not.toBeNull();
  });
});
