"use client";

import type { OrderDTO } from "@/types/order";

/**
 * Payment section of the order detail screen. Owned by Phase 3B (payments); it renders
 * nothing until then. Keep the signature: OrderDetail renders <PaymentPanel order={order} />.
 */
export default function PaymentPanel({ order }: { order: OrderDTO }) {
  void order;
  return null;
}
