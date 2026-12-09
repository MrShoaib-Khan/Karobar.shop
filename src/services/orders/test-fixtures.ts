/** Fixtures for order/customer tests (products are created directly with the Product model). */
import type { Types } from "mongoose";

import type { Actor } from "@/lib/audit";
import { Product, type IProduct } from "@/models/Product";
import type { CreateOrderInput } from "@/validators/orders";

let n = 0;

export async function makeProduct(sellerId: Types.ObjectId, overrides: Partial<IProduct> = {}) {
  n += 1;
  return Product.create({
    sellerId,
    name: `Lawn suit ${n}`,
    slug: `lawn-suit-${n}-${Date.now()}`,
    price: 3000,
    stockQuantity: 10,
    lowStockThreshold: 2,
    sku: `SKU-${n}-${Date.now() % 100000}`,
    ...overrides,
  });
}

export function sellerActor(sellerId: Types.ObjectId): Actor {
  return { type: "seller", id: sellerId.toString(), name: "Test Seller" };
}

export const agentActor: Actor = { type: "agent", id: null };

export function orderInput(items: CreateOrderInput["items"], overrides: Partial<CreateOrderInput> = {}): CreateOrderInput {
  return {
    customer: { name: "Sana Malik", phone: "0300 1112223" },
    items,
    shippingAddress: { line1: "House 5, Street 2", area: "Gulberg", city: "Lahore", province: "Punjab" },
    ...overrides,
  };
}
