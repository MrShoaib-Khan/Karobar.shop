/**
 * Customer risk scoring (Phase 3C). A score 0–100 from the customer's history with *this* seller:
 * refused parcels, cancellations, returns, disputes, orders marked fake, account age and a large
 * cash-on-delivery order compared with the seller's COD cap. Levels: low < 30 ≤ medium < 60 ≤ high.
 *
 * `recomputeRisk(sellerId, customerId)` stores the score, level and reasons on the customer. It is
 * called from `refreshCustomerStats` (so every order change re-scores), and from the returns,
 * claims and fake-order flows. Other phases can call it too.
 */
import type { ClientSession } from "mongoose";

import { DEFAULT_COD_LIMIT } from "@/constants/orders";
import type { PaymentMethod } from "@/constants/payments";
import { RISK_LEVEL_LABELS, riskLevelFor, type PrepaidRuleLevel, type RiskLevel } from "@/constants/risk";
import { HttpError, notFound, toObjectId } from "@/lib/api";
import type { Actor } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import { Claim } from "@/models/Claim";
import { Customer, type ICustomer } from "@/models/Customer";
import { Order, type IOrder } from "@/models/Order";
import { ReturnRequest } from "@/models/ReturnRequest";
import { User } from "@/models/User";
import type { RiskDTO, RiskReasonDTO } from "@/types/returns";
import { fakeOrderSchema } from "@/validators/returns";

import { runInTransaction } from "../inventory/transaction";
import { audit, iso, loadSellerOrder, oid, type Oid } from "../returns/common";
import { loadPolicy } from "../returns/policy";

export interface RiskResult {
  score: number;
  level: RiskLevel;
  reasons: RiskReasonDTO[];
}

/** Points per signal (documented so sellers can be told why). */
export const RISK_POINTS = {
  newCustomer: 10,
  firstSeenToday: 5,
  refusedEach: 25,
  refusedMax: 50,
  cancelledEach: 8,
  cancelledMax: 24,
  returnEach: 8,
  returnMax: 32,
  serialReturner: 15,
  disputeEach: 15,
  disputeMax: 30,
  fakeEach: 50,
  fakeMax: 80,
  highCodValue: 10,
  goodOrderEach: -4,
  goodOrderMax: -20,
} as const;

const OPEN_STATUSES = ["pending", "confirmed", "processing", "shipped"];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const formatRs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;

type OrderLite = Pick<IOrder, "_id" | "status" | "deliveredAt" | "paymentMethod" | "total" | "createdAt" | "statusHistory"> & { auditLog?: { action: string }[] };

/** Pure scoring from the gathered facts (exported for tests and explanations). */
export function scoreRisk(facts: {
  /** Delivered and kept (not returned / disputed). */
  delivered: number;
  /** Delivered at all (incl. returned later); defaults to `delivered`. */
  everDelivered?: number;
  refused: number;
  cancelled: number;
  returns: number;
  disputes: number;
  fake: number;
  customerCreatedAt: Date;
  openCodTotal: number;
  codLimit: number;
  now: Date;
}): RiskResult {
  const reasons: RiskReasonDTO[] = [];
  const add = (code: string, label: string, points: number) => points !== 0 && reasons.push({ code, label, points });

  if (facts.fake > 0) add("fake_order", `Marked as fake / no-show ${plural(facts.fake, "time")}`, Math.min(RISK_POINTS.fakeMax, facts.fake * RISK_POINTS.fakeEach));
  if (facts.refused > 0) add("refused", `Refused ${plural(facts.refused, "parcel")} at the door`, Math.min(RISK_POINTS.refusedMax, facts.refused * RISK_POINTS.refusedEach));
  if (facts.disputes > 0) add("disputes", `${plural(facts.disputes, "complaint")} that the parcel never arrived`, Math.min(RISK_POINTS.disputeMax, facts.disputes * RISK_POINTS.disputeEach));
  if (facts.returns > 0) add("returns", `Asked to return ${plural(facts.returns, "order")}`, Math.min(RISK_POINTS.returnMax, facts.returns * RISK_POINTS.returnEach));
  if (facts.returns >= 3 && facts.returns / Math.max(1, facts.delivered + facts.returns) >= 0.5) {
    add("serial_returner", "Returns most of what they buy", RISK_POINTS.serialReturner);
  }
  if (facts.cancelled > 0) add("cancelled", `Cancelled ${plural(facts.cancelled, "order")}`, Math.min(RISK_POINTS.cancelledMax, facts.cancelled * RISK_POINTS.cancelledEach));
  if ((facts.everDelivered ?? facts.delivered) === 0) {
    add("new_customer", "New customer — no delivered orders yet", RISK_POINTS.newCustomer);
    if (facts.now.getTime() - facts.customerCreatedAt.getTime() < 24 * 60 * 60 * 1000) add("new_account", "First seen today", RISK_POINTS.firstSeenToday);
  }
  if (facts.openCodTotal > 0 && facts.openCodTotal >= Math.round(facts.codLimit * 0.6)) {
    add("high_cod_value", `Large cash-on-delivery order (${formatRs(facts.openCodTotal)})`, RISK_POINTS.highCodValue);
  }
  if (facts.delivered > 0) {
    add("good_history", `${plural(facts.delivered, "order")} delivered and kept`, Math.max(RISK_POINTS.goodOrderMax, facts.delivered * RISK_POINTS.goodOrderEach));
  }

  const score = Math.max(0, Math.min(100, Math.round(reasons.reduce((s, r) => s + r.points, 0))));
  return { score, level: riskLevelFor(score), reasons };
}

/** Gathers the customer's history with this seller and scores it (nothing is written). */
export async function computeRisk(sellerId: Oid, customerId: Oid, options: { session?: ClientSession | null; now?: Date } = {}): Promise<RiskResult & { customer: ICustomer }> {
  const session = options.session ?? undefined;
  const now = options.now ?? new Date();
  const customer = await Customer.findOne({ _id: oid(customerId), sellerId: oid(sellerId) }, null, { session }).lean<ICustomer>();
  if (!customer) throw notFound("Customer not found");

  const [orders, requests, notReceivedClaims, seller] = await Promise.all([
    Order.find(
      { sellerId: oid(sellerId), customerId: customer._id },
      { status: 1, deliveredAt: 1, paymentMethod: 1, total: 1, createdAt: 1, "statusHistory.by.type": 1, "statusHistory.status": 1, "auditLog.action": 1 },
      { session }
    ).lean<OrderLite[]>(),
    ReturnRequest.find({ sellerId: oid(sellerId), customerId: customer._id, status: { $nin: ["cancelled"] } }, { orderId: 1, isDispute: 1, status: 1 }, { session }).lean(),
    Claim.find({ sellerId: oid(sellerId), customerId: customer._id, type: "delivered_not_received" }, { orderId: 1, returnRequestId: 1 }, { session }).lean(),
    User.findById(oid(sellerId), { "settings.codLimit": 1 }, { session }).lean(),
  ]);

  const fake = new Set((customer.fakeOrderIds ?? []).map(String));
  let delivered = 0;
  let refused = 0;
  let cancelled = 0;
  let openCodTotal = 0;
  const returnedOrders = new Set<string>();

  for (const o of orders) {
    const id = o._id.toString();
    if (fake.has(id)) continue;
    const returning = o.status === "return_initiated" || o.status === "returned";
    if (o.status === "delivered") delivered += 1;
    else if (returning && o.deliveredAt) returnedOrders.add(id);
    else if (returning) {
      // Parcel came back without being delivered: refused at the door, unless the seller cancelled it in transit.
      const sellerRecalled = (o.auditLog ?? []).some((a) => a.action === "order.cancelled_after_pickup");
      if (!sellerRecalled) refused += 1;
    } else if (o.status === "cancelled") {
      const last = [...(o.statusHistory ?? [])].reverse().find((h) => h.status === "cancelled");
      if (last?.by?.type !== "system") cancelled += 1; // auto-cancel for a late seller is not the customer's fault
    }
    if (OPEN_STATUSES.includes(o.status) && o.paymentMethod === "cod") openCodTotal = Math.max(openCodTotal, o.total);
  }

  const disputeOrders = new Set<string>();
  for (const r of requests) {
    if (r.isDispute) disputeOrders.add(r.orderId.toString());
    else if (r.status !== "rejected") returnedOrders.add(r.orderId.toString());
  }
  for (const c of notReceivedClaims) disputeOrders.add(c.orderId.toString());

  // An order that was returned (or disputed) isn't also "delivered and kept".
  const everDelivered = orders.filter((o) => o.deliveredAt && !fake.has(o._id.toString())).length;
  for (const o of orders) if (o.status === "delivered" && (returnedOrders.has(o._id.toString()) || disputeOrders.has(o._id.toString()))) delivered -= 1;

  const result = scoreRisk({
    delivered: Math.max(0, delivered),
    everDelivered,
    refused,
    cancelled,
    returns: returnedOrders.size,
    disputes: disputeOrders.size,
    fake: fake.size,
    customerCreatedAt: new Date(customer.createdAt),
    openCodTotal,
    codLimit: seller?.settings?.codLimit ?? DEFAULT_COD_LIMIT,
    now,
  });
  return { ...result, customer };
}

export function toRiskDTO(c: Pick<ICustomer, "_id" | "riskScore" | "riskLevel" | "riskReasons" | "isBlocked" | "fakeOrderIds" | "riskUpdatedAt">): RiskDTO {
  return {
    customerId: c._id.toString(),
    score: c.riskScore ?? 0,
    level: c.riskLevel ?? riskLevelFor(c.riskScore ?? 0),
    reasons: (c.riskReasons ?? []).map((r) => ({ code: r.code, label: r.label, points: r.points })),
    isBlocked: Boolean(c.isBlocked),
    fakeOrderIds: (c.fakeOrderIds ?? []).map(String),
    updatedAt: iso(c.riskUpdatedAt),
  };
}

/** Recomputes and stores the customer's risk score, level, reasons and flags. Returns the new risk. */
export async function recomputeRisk(sellerId: Oid, customerId: Oid, options: { session?: ClientSession | null; now?: Date } = {}): Promise<RiskDTO> {
  await connectDB();
  const { score, level, reasons, customer } = await computeRisk(sellerId, customerId, options);
  const flags = reasons.filter((r) => r.points > 0 && r.code !== "new_customer" && r.code !== "new_account").map((r) => r.code);
  const riskUpdatedAt = options.now ?? new Date();
  await Customer.updateOne(
    { _id: customer._id, sellerId: oid(sellerId) },
    { $set: { riskScore: score, riskLevel: level, riskReasons: reasons, riskFlags: flags, riskUpdatedAt } },
    { session: options.session ?? undefined }
  );
  return toRiskDTO({ ...customer, riskScore: score, riskLevel: level, riskReasons: reasons, riskUpdatedAt });
}

export async function getCustomerRisk(sellerId: Oid, customerId: string): Promise<RiskDTO> {
  await connectDB();
  const id = toObjectId(customerId, "Customer");
  const customer = await Customer.findOne({ _id: id, sellerId: oid(sellerId) }).lean<ICustomer>();
  if (!customer) throw notFound("Customer not found");
  // Customers scored before Phase 3C (or never re-scored) are computed on first view.
  if (!customer.riskUpdatedAt) return recomputeRisk(sellerId, id);
  return toRiskDTO(customer);
}

const LEVEL_RANK: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };

/** True when the seller's rule asks this risk level to pay in advance. */
export function prepaidRequired(rule: PrepaidRuleLevel, level: RiskLevel): boolean {
  return rule !== "off" && LEVEL_RANK[level] >= LEVEL_RANK[rule];
}

/**
 * Seller rule "require advance payment above risk level X": throws 422 PREPAID_REQUIRED for a
 * cash-on-delivery order from a customer at or above that level. Called by `createOrder`.
 */
export async function assertCodAllowedForRisk(
  sellerId: Oid,
  customer: Pick<ICustomer, "riskLevel" | "riskScore" | "name">,
  paymentMethod: PaymentMethod,
  total: number,
  options: { session?: ClientSession | null } = {}
): Promise<void> {
  if (paymentMethod !== "cod" || total <= 0) return;
  const level = customer.riskLevel ?? riskLevelFor(customer.riskScore ?? 0);
  if (level === "low") return;
  const policy = await loadPolicy(sellerId, options);
  if (!prepaidRequired(policy.prepaidRiskLevel, level)) return;
  const message = `${customer.name} is ${RISK_LEVEL_LABELS[level].toLowerCase()} (refused, cancelled or returned orders before). Your rule asks for advance payment — choose bank transfer, JazzCash or EasyPaisa.`;
  throw new HttpError(422, message, { code: "PREPAID_REQUIRED", errors: { paymentMethod: [message] } });
}

/**
 * Marks (or unmarks) an order as fake / no-show: adds to the customer's risk and can block them
 * at the same time (repeat offenders). Returns the customer's new risk.
 */
export async function markFakeOrder(sellerId: Oid, orderId: string, input: { fake: boolean; block?: boolean; reason?: string | null }, actor: Actor): Promise<RiskDTO> {
  const data = fakeOrderSchema.parse(input);
  await connectDB();
  return runInTransaction(async (session) => {
    const order = await loadSellerOrder(sellerId, orderId, session);
    const note = data.reason ?? undefined;
    await Customer.updateOne(
      { _id: order.customerId, sellerId: oid(sellerId) },
      data.fake ? { $addToSet: { fakeOrderIds: order._id } } : { $pull: { fakeOrderIds: order._id } },
      { session }
    );
    await Order.updateOne(
      { _id: order._id, sellerId: oid(sellerId) },
      { $push: { auditLog: audit(actor, data.fake ? "order.marked_fake" : "order.unmarked_fake", undefined, note) } },
      { session }
    );
    if (data.fake && data.block) {
      await Customer.updateOne(
        { _id: order.customerId, sellerId: oid(sellerId), isBlocked: { $ne: true } },
        { $set: { isBlocked: true, blockedReason: data.reason ?? `Fake order ${order.orderNumber}`, blockedAt: new Date() } },
        { session }
      );
    }
    return recomputeRisk(sellerId, order.customerId, { session });
  });
}
