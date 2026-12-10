/** Fixtures for shipping tests. */
import type { Types } from "mongoose";

import { PricingPlan } from "@/models/PricingPlan";
import { transitionOrder, createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { createTestSeller } from "@/test/helpers";
import type { CreateOrderInput } from "@/validators/orders";

/** A seller in Lahore (business address = pickup address). */
export async function shippingSeller(overrides: { city?: string; markupPercent?: number } = {}) {
  const t = await createTestSeller({
    businessProfile: { city: overrides.city ?? "Lahore", province: "Punjab", address: "Shop 12, Liberty Market", contactPhone: "+923001110000" } as never,
  });
  if (overrides.markupPercent) await PricingPlan.create({ sellerId: t.user._id, planType: "custom", shippingMarkupPercent: overrides.markupPercent, isActive: true });
  return { ...t, sellerId: t.user._id, actor: sellerActor(t.user._id) };
}

/** A confirmed COD order (1 × 700 g product, Rs 3,000) to `city`. */
export async function confirmedOrder(sellerId: Types.ObjectId, opts: { city?: string; weightGrams?: number; quantity?: number; overrides?: Partial<CreateOrderInput>; status?: "pending" | "confirmed" | "processing" } = {}) {
  const product = await makeProduct(sellerId, { weightGrams: opts.weightGrams ?? 700, stockQuantity: 50 });
  const order = await createOrder(
    sellerId,
    orderInput([{ productId: product._id.toString(), quantity: opts.quantity ?? 1 }], {
      shippingAddress: { line1: "House 5, Street 2", area: "Clifton", city: opts.city ?? "Karachi", province: "Sindh" },
      ...opts.overrides,
    }),
    sellerActor(sellerId)
  );
  const status = opts.status ?? "confirmed";
  if (status !== "pending") await transitionOrder(sellerId, order.id, "confirmed", sellerActor(sellerId));
  if (status === "processing") await transitionOrder(sellerId, order.id, "processing", sellerActor(sellerId));
  return { order, product };
}
