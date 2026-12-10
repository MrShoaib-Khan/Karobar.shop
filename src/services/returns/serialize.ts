import { COURIER_CLAIM_RULES, DEFAULT_CLAIM_RULE, claimTimelineText } from "@/constants/claims";
import { courierName } from "@/constants/couriers";
import { decryptMaybe } from "@/lib/crypto";
import type { IClaim } from "@/models/Claim";
import type { IOrder } from "@/models/Order";
import type { IReturnRequest } from "@/models/ReturnRequest";
import type { ClaimDTO, ReturnDetailDTO, ReturnSummaryDTO } from "@/types/returns";

import { toActorDTO } from "../orders/serialize";

import { fileRef, iso } from "./common";

type OrderBits = Pick<IOrder, "_id" | "orderNumber" | "customerSnapshot" | "items">;

export function toReturnSummary(r: IReturnRequest, order: Pick<IOrder, "orderNumber" | "customerSnapshot"> | null | undefined): ReturnSummaryDTO {
  return {
    id: r._id.toString(),
    orderId: r.orderId.toString(),
    orderNumber: order?.orderNumber ?? "",
    customer: { id: r.customerId.toString(), name: order?.customerSnapshot?.name ?? "" },
    type: r.type,
    reason: r.reason,
    status: r.status,
    requestedResolution: r.requestedResolution ?? null,
    resolution: r.resolution,
    isDispute: Boolean(r.isDispute),
    escalated: Boolean(r.escalation),
    waitingForCustomer: Boolean(r.infoRequest && !r.infoRequest.answeredAt && r.status === "requested"),
    itemsCount: (r.items ?? []).reduce((n, i) => n + i.quantity, 0),
    requestedAmount: r.requestedAmount ?? 0,
    approvedAmount: r.approvedAmount ?? null,
    photosCount: (r.photos ?? []).length,
    createdAt: iso(r.createdAt)!,
  };
}

export function toReturnDetailBase(r: IReturnRequest, order: OrderBits): Omit<ReturnDetailDTO, "refunds" | "claims" | "order" | "risk" | "replacementOrder"> {
  const lines = new Map(order.items.map((i) => [i._id.toString(), i]));
  return {
    ...toReturnSummary(r, order),
    description: r.description ?? "",
    items: (r.items ?? []).map((i) => {
      const line = lines.get(i.orderItemId.toString());
      return {
        orderItemId: i.orderItemId.toString(),
        name: i.name,
        quantity: i.quantity,
        approvedQuantity: i.approvedQuantity ?? null,
        unitPrice: line?.unitPrice ?? 0,
        imageUrl: line?.imageFileId ? `/api/files/${line.imageFileId.toString()}` : null,
      };
    }),
    photos: (r.photos ?? []).map(fileRef),
    returnShippingPaidBy: r.returnShippingPaidBy,
    requiresReturn: r.requiresReturn !== false,
    sellerNote: r.sellerNote ?? null,
    rejectionReason: r.rejectionReason ?? null,
    instructions: r.instructions ?? null,
    refundAccount: r.refundAccount
      ? {
          method: r.refundAccount.method,
          accountTitle: r.refundAccount.accountTitle,
          accountNumber: decryptMaybe(r.refundAccount.accountNumber) ?? "",
          bankName: r.refundAccount.bankName ?? null,
        }
      : null,
    infoRequest: r.infoRequest
      ? {
          question: r.infoRequest.question,
          askedAt: iso(r.infoRequest.askedAt)!,
          answer: r.infoRequest.answer ?? null,
          answeredAt: iso(r.infoRequest.answeredAt),
          photos: (r.infoRequest.photos ?? []).map(fileRef),
        }
      : null,
    escalation: r.escalation
      ? { at: iso(r.escalation.at)!, reason: r.escalation.reason, resolvedAt: iso(r.escalation.resolvedAt), resolution: r.escalation.resolution ?? null }
      : null,
    receivedAt: iso(r.receivedAt),
    restockAction: r.restockAction ?? null,
    priceDifference: r.priceDifference ?? null,
    phoneVerified: Boolean(r.phoneVerifiedAt),
    statusHistory: (r.statusHistory ?? []).map((h) => ({ status: h.status, at: iso(h.at)!, by: toActorDTO(h.by), ...(h.note ? { note: h.note } : {}) })),
    updatedAt: iso(r.updatedAt)!,
  };
}

export function toClaimDTO(c: IClaim, order: Pick<IOrder, "orderNumber"> | null | undefined): ClaimDTO {
  const rule = c.courier ? COURIER_CLAIM_RULES[c.courier] : DEFAULT_CLAIM_RULE;
  return {
    id: c._id.toString(),
    orderId: c.orderId.toString(),
    orderNumber: order?.orderNumber ?? "",
    returnRequestId: c.returnRequestId ? c.returnRequestId.toString() : null,
    type: c.type,
    status: c.status,
    courier: c.courier ?? null,
    courierName: c.courier ? courierName(c.courier) : "Self delivery / unknown courier",
    trackingNumber: c.trackingNumber ?? null,
    declaredValue: c.declaredValue,
    description: c.description ?? null,
    evidence: (c.evidence ?? []).map(fileRef),
    courierReference: c.courierReference ?? null,
    howToFile: rule.howToFile,
    proofNeeded: rule.proof,
    timeline: claimTimelineText(rule),
    filedAt: iso(c.filedAt),
    expectedBy: iso(c.expectedBy),
    resolvedAt: iso(c.resolvedAt),
    reimbursedAmount: c.reimbursedAmount ?? null,
    rejectionReason: c.rejectionReason ?? null,
    createdAt: iso(c.createdAt)!,
  };
}
