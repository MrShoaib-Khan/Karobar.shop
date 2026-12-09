/** Shared helpers for the products/categories route tests. */
import { Types } from "mongoose";

import * as categoriesRoute from "@/app/(backend)/api/categories/route";
import * as productsRoute from "@/app/(backend)/api/products/route";
import Order from "@/models/Order";
import { callRoute, makeRequest, type RouteResult } from "@/test/helpers";

export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3, 4]);

export function pngFile(name = "photo.png", bytes: Buffer = PNG, type = "image/png"): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

export async function createProductVia(cookie: string, body: Record<string, unknown>): Promise<RouteResult> {
  return callRoute(productsRoute.POST, makeRequest("/api/products", { cookie, body }));
}

/** Creates a product and returns its DTO (fails the test on a non-201). */
export async function newProduct(cookie: string, body: Record<string, unknown> = {}) {
  const res = await createProductVia(cookie, { name: "Lawn Suit", price: 4500, stockQuantity: 10, ...body });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.product as { id: string; [k: string]: unknown };
}

export async function listVia(cookie: string, searchParams: Record<string, string | number | boolean | undefined> = {}) {
  return callRoute(productsRoute.GET, makeRequest("/api/products", { cookie, searchParams }));
}

export async function newCategory(cookie: string, name: string) {
  const res = await callRoute(categoriesRoute.POST, makeRequest("/api/categories", { cookie, body: { name } }));
  if (res.status !== 201) throw new Error(`category failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.category as { id: string; name: string };
}

/** Inserts a bare order that references a product (bypasses the order service). */
export async function insertOrderFor(sellerId: Types.ObjectId, productId: string, imageFileId?: string) {
  await Order.collection.insertOne({
    sellerId,
    orderNumber: `KRB-${Math.floor(Math.random() * 1e6)}`,
    publicToken: new Types.ObjectId().toString(),
    customerId: new Types.ObjectId(),
    customerSnapshot: { name: "Test Customer" },
    items: [
      {
        _id: new Types.ObjectId(),
        productId: new Types.ObjectId(productId),
        name: "Snapshot",
        imageFileId: imageFileId ? new Types.ObjectId(imageFileId) : null,
        unitPrice: 100,
        quantity: 1,
        lineTotal: 100,
      },
    ],
    subtotal: 100,
    total: 100,
    status: "pending",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}
