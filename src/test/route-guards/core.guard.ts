import { expect } from "vitest";

import { saveFile } from "@/lib/storage";
import { Category } from "@/models/Category";
import { Customer } from "@/models/Customer";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";

import { defineGuards, pngForm } from "./registry";

export default defineGuards({
  prefixes: ["products", "categories", "orders", "customers"],
  async setup(sellerId) {
    const product = await makeProduct(sellerId, { name: "Owner's shawl", stockQuantity: 7 });
    const img = await saveFile(Buffer.from("x"), { filename: "a.png", contentType: "image/png", sellerId, visibility: "public" });
    await Product.updateOne({ _id: product._id }, { $push: { images: img.id } });
    const category = await Category.create({ sellerId, name: "Owner cat", slug: "owner-cat" });
    const order = await createOrder(sellerId, orderInput([{ productId: product._id.toString(), quantity: 1 }]), sellerActor(sellerId));
    const customer = (await Customer.findOne({ sellerId }).lean())!;
    return {
      products: {
        params: { id: product._id.toString(), imageId: img.id.toString() },
        async verifyUnchanged() {
          const p = await Product.findById(product._id).lean();
          expect(p).toMatchObject({ name: "Owner's shawl", stockQuantity: 6, price: 3000 });
          expect(p!.images).toHaveLength(1);
        },
      },
      categories: {
        params: { id: category._id.toString() },
        async verifyUnchanged() {
          expect(await Category.findById(category._id).lean()).toMatchObject({ name: "Owner cat" });
        },
      },
      orders: {
        params: { id: order.id },
        async verifyUnchanged() {
          const o = await Order.findById(order.id).lean();
          expect(o).toMatchObject({ status: "pending", shippingFee: 0 });
          expect(o!.notes).toHaveLength(0);
        },
      },
      customers: {
        params: { id: customer._id.toString() },
        async verifyUnchanged() {
          expect((await Customer.findById(customer._id).lean())!.isBlocked).toBe(false);
        },
      },
    };
  },
  bodies: {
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
  },
});
