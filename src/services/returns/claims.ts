/**
 * Courier claims (PLAN §4): lost in transit, damaged by the courier, "delivered but not received".
 * open → filed (courier reference, expected decision date from the courier's timeline) →
 * reimbursed (writes a `claim` ledger credit) | rejected. While a claim or dispute is open the
 * order is flagged `disputed`.
 */
import { Types, type ClientSession } from "mongoose";

import { COURIER_CLAIM_RULES, DEFAULT_CLAIM_RULE, type ClaimType } from "@/constants/claims";
import { HttpError, badRequest, notFound, toObjectId } from "@/lib/api";
import type { Actor } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import { getFile } from "@/lib/storage";
import { Claim, type IClaim } from "@/models/Claim";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Order, type IOrder } from "@/models/Order";
import { ReturnRequest } from "@/models/ReturnRequest";
import { Shipment } from "@/models/Shipment";
import type { ClaimDTO } from "@/types/returns";
import { claimListQuerySchema, createClaimSchema, fileClaimSchema, resolveClaimSchema, type CreateClaimInput } from "@/validators/returns";

import { runInTransaction } from "../inventory/transaction";
import { recomputeRisk } from "../risk";

import { audit, loadSellerOrder, oid, toActorDoc, type Oid, type ServiceOptions } from "./common";
import { toClaimDTO } from "./serialize";

const formatRs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;
const ACTIVE: IClaim["status"][] = ["open", "filed"];

/** Adds working days (Mon–Sat; Pakistani couriers work Saturdays, not Sundays). */
export function addWorkingDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0) left -= 1;
  }
  return d;
}

function assertTypeFitsOrder(type: ClaimType, order: IOrder) {
  const shipped = Boolean(order.pickedUpAt || order.shippedAt) || ["shipped", "delivered", "return_initiated", "returned"].includes(order.status);
  if (!shipped) throw new HttpError(409, "This order hasn't been handed to a courier yet.", { code: "NOT_SHIPPED" });
  if (type === "lost_in_transit" && order.status === "delivered") {
    throw new HttpError(409, "The courier marked this order delivered — use “Delivered but not received”.", { code: "INVALID_CLAIM_TYPE" });
  }
  if (type === "delivered_not_received" && !order.deliveredAt) {
    throw new HttpError(409, "The courier hasn't marked this order delivered — use “Lost in transit”.", { code: "INVALID_CLAIM_TYPE" });
  }
}

/** Clears `Order.disputed` when no claim and no customer dispute is still open. */
export async function refreshDisputedFlag(sellerId: Oid, orderId: Types.ObjectId, session: ClientSession): Promise<void> {
  const [claims, disputes] = await Promise.all([
    Claim.countDocuments({ sellerId: oid(sellerId), orderId, status: { $in: ACTIVE } }, { session }),
    ReturnRequest.countDocuments({ sellerId: oid(sellerId), orderId, $or: [{ isDispute: true }, { escalation: { $ne: null } }], status: { $in: ["requested", "escalated"] } }, { session }),
  ]);
  await Order.updateOne({ _id: orderId, sellerId: oid(sellerId) }, { $set: { disputed: claims + disputes > 0 } }, { session });
}

/** Keeps the parcel's claim status in step (the Shipping page moves settled lost parcels out of "Problems"). */
async function syncShipmentClaim(claim: Pick<IClaim, "shipmentId">, status: IClaim["status"], now: Date, session: ClientSession) {
  if (!claim.shipmentId) return;
  const resolved = status === "reimbursed" || status === "rejected";
  await Shipment.updateOne({ _id: claim.shipmentId }, { $set: { claimStatus: status, claimResolvedAt: resolved ? now : null } }, { session });
}

export async function createClaim(sellerId: Oid, input: CreateClaimInput, actor: Actor, options: ServiceOptions = {}): Promise<ClaimDTO> {
  const data = createClaimSchema.parse(input);
  await connectDB();

  // Evidence must be files this seller uploaded.
  for (const [index, id] of data.evidence.entries()) {
    const file = await getFile(id);
    if (!file || file.sellerId !== sellerId.toString()) throw badRequest("Photo not found — upload it again", { [`evidence.${index}`]: ["Photo not found"] }, "VALIDATION_ERROR");
  }

  return runInTransaction(async (session) => {
    const order = await loadSellerOrder(sellerId, data.orderId, session);
    assertTypeFitsOrder(data.type, order);
    const existing = await Claim.exists({ sellerId: oid(sellerId), orderId: order._id, type: data.type, status: { $in: ACTIVE } }).session(session);
    if (existing) throw new HttpError(409, "There's already an open claim like this for the order.", { code: "CLAIM_EXISTS" });

    let returnRequestId: Types.ObjectId | null = null;
    if (data.returnRequestId) {
      const req = await ReturnRequest.findOne({ _id: new Types.ObjectId(data.returnRequestId), sellerId: oid(sellerId), orderId: order._id }, { _id: 1 }, { session }).lean();
      if (!req) throw notFound("Return request not found");
      returnRequestId = req._id;
    }

    const shipment = order.shipmentId ? await Shipment.findOne({ _id: order.shipmentId, sellerId: oid(sellerId) }, { courier: 1, trackingNumber: 1, codAmount: 1 }, { session }).lean() : null;
    const courier = order.courier ?? shipment?.courier ?? null;
    const declaredValue = data.declaredValue ?? (shipment?.codAmount || order.subtotal);
    const by = toActorDoc(actor);
    const now = options.now ?? new Date();

    const [claim] = await Claim.create(
      [
        {
          sellerId: oid(sellerId),
          orderId: order._id,
          customerId: order.customerId,
          shipmentId: order.shipmentId ?? null,
          returnRequestId,
          type: data.type,
          status: "open",
          courier,
          trackingNumber: order.trackingNumber ?? shipment?.trackingNumber ?? null,
          declaredValue,
          description: data.description ?? null,
          evidence: data.evidence.map((id) => new Types.ObjectId(id)),
          statusHistory: [{ status: "open", at: now, by }],
          auditLog: [audit(actor, "claim.opened", undefined, `${data.type} — declared ${formatRs(declaredValue)}`)],
          createdBy: by,
        },
      ],
      { session }
    );
    await Order.updateOne(
      { _id: order._id },
      { $set: { disputed: true }, $push: { auditLog: audit(actor, "claim.opened", undefined, `Courier claim opened (${data.type.replace(/_/g, " ")})`) } },
      { session }
    );
    if (data.type === "delivered_not_received") await recomputeRisk(sellerId, order.customerId, { session });
    await syncShipmentClaim(claim, "open", now, session);
    return toClaimDTO(claim.toObject(), order);
  }, options.session);
}

async function loadClaim(sellerId: Oid, claimId: string, session?: ClientSession | null): Promise<IClaim> {
  const id = toObjectId(claimId, "Claim");
  const claim = await Claim.findOne({ _id: id, sellerId: oid(sellerId) }, null, { session: session ?? undefined }).lean<IClaim>();
  if (!claim) throw notFound("Claim not found");
  return claim;
}

/** open → filed: the claim was raised with the courier (their reference); expected decision date from the courier's timeline. */
export async function fileClaim(sellerId: Oid, claimId: string, input: { courierReference: string }, actor: Actor, options: ServiceOptions = {}): Promise<ClaimDTO> {
  const data = fileClaimSchema.parse(input);
  await connectDB();
  return runInTransaction(async (session) => {
    const claim = await loadClaim(sellerId, claimId, session);
    if (claim.status !== "open") throw new HttpError(409, "Only open claims can be filed.", { code: "INVALID_CLAIM_STATUS" });
    const now = options.now ?? new Date();
    const rule = claim.courier ? COURIER_CLAIM_RULES[claim.courier] : DEFAULT_CLAIM_RULE;
    const expectedBy = rule.maxWorkingDays ? addWorkingDays(now, rule.maxWorkingDays) : null;
    const updated = await Claim.findOneAndUpdate(
      { _id: claim._id, status: "open" },
      {
        $set: { status: "filed", courierReference: data.courierReference, filedAt: now, expectedBy },
        $push: { statusHistory: { status: "filed", at: now, by: toActorDoc(actor), note: data.courierReference }, auditLog: audit(actor, "claim.filed", undefined, data.courierReference) },
      },
      { session, returnDocument: "after" }
    ).lean<IClaim>();
    if (!updated) throw new HttpError(409, "This claim was just changed. Refresh and try again.", { code: "INVALID_CLAIM_STATUS" });
    await syncShipmentClaim(claim, "filed", now, session);
    const order = await Order.findById(claim.orderId, { orderNumber: 1 }, { session }).lean();
    return toClaimDTO(updated, order);
  });
}

/**
 * The courier decided: reimbursed (amount ≤ declared value → `claim` ledger credit) or rejected.
 * The order's `disputed` flag clears when nothing else is open.
 */
export async function resolveClaim(
  sellerId: Oid,
  claimId: string,
  input: { outcome: "reimbursed" | "rejected"; amount?: number; reason?: string | null },
  actor: Actor,
  options: ServiceOptions = {}
): Promise<ClaimDTO> {
  const data = resolveClaimSchema.parse(input);
  await connectDB();
  return runInTransaction(async (session) => {
    const claim = await loadClaim(sellerId, claimId, session);
    if (!ACTIVE.includes(claim.status)) throw new HttpError(409, `This claim is already ${claim.status}.`, { code: "INVALID_CLAIM_STATUS" });
    const now = options.now ?? new Date();
    const by = toActorDoc(actor);
    const order = await Order.findById(claim.orderId, { orderNumber: 1, customerId: 1 }, { session }).lean();

    const set: Record<string, unknown> = { status: data.outcome, resolvedAt: now };
    let note: string;
    if (data.outcome === "reimbursed") {
      const amount = data.amount!;
      if (amount > claim.declaredValue) {
        const message = `Couriers pay at most the declared value (${formatRs(claim.declaredValue)}).`;
        throw new HttpError(422, message, { code: "CLAIM_TOO_LARGE", errors: { amount: [message] } });
      }
      const [entry] = await LedgerEntry.create(
        [
          {
            sellerId: oid(sellerId),
            type: "claim",
            direction: "credit",
            amount,
            status: "settled",
            orderId: claim.orderId,
            shipmentId: claim.shipmentId ?? null,
            courier: claim.courier ?? null,
            reference: claim.courierReference ?? null,
            description: `Courier claim reimbursed — ${order?.orderNumber ?? ""}`.trim(),
            occurredAt: now,
            settledAt: now,
            createdBy: by,
            metadata: { claimId: claim._id.toString(), claimType: claim.type },
          },
        ],
        { session }
      );
      set.reimbursedAmount = amount;
      set.ledgerEntryId = entry._id;
      note = `Reimbursed ${formatRs(amount)}`;
    } else {
      set.rejectionReason = data.reason ?? null;
      note = `Rejected: ${data.reason}`;
    }

    const updated = await Claim.findOneAndUpdate(
      { _id: claim._id, status: claim.status },
      { $set: set, $push: { statusHistory: { status: data.outcome, at: now, by, note }, auditLog: audit(actor, `claim.${data.outcome}`, undefined, note) } },
      { session, returnDocument: "after" }
    ).lean<IClaim>();
    if (!updated) throw new HttpError(409, "This claim was just changed. Refresh and try again.", { code: "INVALID_CLAIM_STATUS" });
    await Order.updateOne({ _id: claim.orderId }, { $push: { auditLog: audit(actor, `claim.${data.outcome}`, undefined, note) } }, { session });
    await refreshDisputedFlag(sellerId, claim.orderId, session);
    await syncShipmentClaim(claim, data.outcome, now, session);
    return toClaimDTO(updated, order);
  });
}

export async function listClaims(sellerId: Oid, query: Record<string, unknown> = {}): Promise<ClaimDTO[]> {
  const q = claimListQuerySchema.parse(query);
  await connectDB();
  const filter: Record<string, unknown> = { sellerId: oid(sellerId) };
  if (q.status === "active") filter.status = { $in: ACTIVE };
  else if (q.status !== "all") filter.status = q.status;
  if (q.orderId) filter.orderId = new Types.ObjectId(q.orderId);
  const rows = await Claim.find(filter).sort({ createdAt: -1 }).limit(200).lean<IClaim[]>();
  const orders = await Order.find({ _id: { $in: [...new Set(rows.map((r) => r.orderId.toString()))].map((id) => new Types.ObjectId(id)) } }, { orderNumber: 1 }).lean();
  const byId = new Map(orders.map((o) => [o._id.toString(), o]));
  return rows.map((c) => toClaimDTO(c, byId.get(c.orderId.toString())));
}

export async function getClaim(sellerId: Oid, claimId: string): Promise<ClaimDTO> {
  await connectDB();
  const claim = await loadClaim(sellerId, claimId);
  const order = await Order.findById(claim.orderId, { orderNumber: 1 }).lean();
  return toClaimDTO(claim, order);
}
