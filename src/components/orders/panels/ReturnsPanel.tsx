"use client";

import type { OrderDTO } from "@/types/order";

/**
 * Returns section of the order detail screen. Owned by Phase 3C (returns); it renders
 * nothing until then. Keep the signature: OrderDetail renders <ReturnsPanel order={order} />.
 */
export default function ReturnsPanel({ order }: { order: OrderDTO }) {
  void order;
  return null;
}
