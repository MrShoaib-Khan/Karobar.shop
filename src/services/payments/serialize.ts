import { fileUrl } from "@/lib/storage";
import type { IOrder } from "@/models/Order";
import type { IPayment } from "@/models/Payment";
import type { PaymentDTO } from "@/types/payments";

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

export function dueOf(order: Pick<IOrder, "total" | "amountPaid">): number {
  return Math.max(0, order.total - (order.amountPaid ?? 0));
}

export function overpaidOf(order: Pick<IOrder, "total" | "amountPaid">): number {
  return Math.max(0, (order.amountPaid ?? 0) - order.total);
}

type OrderBits = Pick<IOrder, "orderNumber" | "customerSnapshot" | "total" | "amountPaid" | "paymentStatus">;

export function toPaymentDTO(p: IPayment, order?: OrderBits | null): PaymentDTO {
  const raw = (p.raw ?? {}) as { gatewayTxnId?: string | null };
  return {
    id: p._id.toString(),
    orderId: p.orderId.toString(),
    orderNumber: order?.orderNumber ?? null,
    customerName: order?.customerSnapshot?.name ?? null,
    method: p.method,
    provider: p.provider,
    amount: p.amount,
    claimedAmount: p.claimedAmount ?? null,
    expectedAmount: p.expectedAmount,
    status: p.status,
    reference: p.proof?.reference ?? null,
    senderName: p.proof?.senderName ?? null,
    proofUrl: p.proof?.fileId ? fileUrl(p.proof.fileId) : null,
    gatewayTxnId: raw.gatewayTxnId ?? null,
    rejectionReason: p.rejectionReason ?? null,
    verifiedAt: iso(p.verifiedAt),
    verifiedBy: p.verifiedBy ? p.verifiedBy.name ?? (p.verifiedBy.type === "seller" ? "You" : p.verifiedBy.type) : null,
    createdAt: iso(p.createdAt)!,
    order: order ? { total: order.total, amountPaid: order.amountPaid ?? 0, due: dueOf(order), paymentStatus: order.paymentStatus } : null,
  };
}
