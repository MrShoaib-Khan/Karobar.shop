"use client";

import type { OrderDTO } from "@/types/order";

/**
 * Shipping section of the order detail screen. Owned by Phase 3A (shipping); it renders
 * nothing until then. Keep the signature: OrderDetail renders <ShippingPanel order={order} />.
 */
export default function ShippingPanel({ order }: { order: OrderDTO }) {
  void order;
  return null;
}
