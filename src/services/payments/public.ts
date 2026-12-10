/**
 * The customer-facing side: `/pay/<token>` data, proof uploads and gateway checkouts. Everything
 * is looked up by `Order.publicToken` only and returns no internal ids.
 */
import { randomBytes } from "node:crypto";

import { PAYMENT_METHOD_LABELS } from "@/constants/payments";
import { HttpError, conflict, notFound } from "@/lib/api";
import { auditEntry } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import { getGateway, gatewayFor, type CallbackPayload, type GatewayName } from "@/lib/payments";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MAX_IMAGE_BYTES, deleteFile, fileUrl, readImageUpload, saveFile } from "@/lib/storage";
import { Notification } from "@/models/Notification";
import { Order, type IOrder } from "@/models/Order";
import { Payment, type IPayment } from "@/models/Payment";
import { User } from "@/models/User";
import { formatRs, itemLabel } from "@/services/orders/format";
import type { CheckoutStartDTO, PayPageState, PublicPayDTO } from "@/types/payments";
import { proofUploadSchema, type GatewayMethod, type ProofUploadInput } from "@/validators/payments";

import { runInTransaction } from "../inventory/transaction";

import { recordPayment } from "./record";
import { dueOf } from "./serialize";
import { customerMethods, loadPaymentSettings } from "./settings";

/** Pay links stop working this long after the order was placed. */
export const PAY_LINK_TTL_DAYS = 30;
/** Proofs waiting for the seller per order (more must wait for a review). */
export const MAX_PENDING_PROOFS = 3;
export const PROOF_LIMITS = { perOrderPerHour: 5, perIpPerHour: 10 } as const;
export const CHECKOUT_LIMITS = { perOrderPerHour: 10, perIpPerHour: 20 } as const;

const CUSTOMER = { type: "customer" as const, id: null };
const SYSTEM = { type: "system" as const, id: null, name: "Payment gateway" };

async function orderByToken(token: string): Promise<IOrder> {
  await connectDB();
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) throw notFound("This payment link is not valid");
  const order = await Order.findOne({ publicToken: token }).lean<IOrder>();
  if (!order) throw notFound("This payment link is not valid");
  return order;
}

export function payPageState(order: Pick<IOrder, "status" | "paymentStatus" | "total" | "amountPaid" | "createdAt">, now = new Date()): PayPageState {
  if (order.status === "cancelled") return "cancelled";
  if (order.paymentStatus === "paid" || order.paymentStatus === "refunded" || order.paymentStatus === "partially_refunded" || dueOf(order) === 0) return "paid";
  if (order.status === "returned" || order.status === "return_initiated") return "expired";
  if (now.getTime() - new Date(order.createdAt).getTime() > PAY_LINK_TTL_DAYS * 24 * 60 * 60 * 1000) return "expired";
  return "payable";
}

function assertPayable(order: IOrder) {
  const state = payPageState(order);
  if (state === "payable") return;
  const messages: Record<Exclude<PayPageState, "payable">, string> = {
    paid: "This order is already paid. Shukriya!",
    cancelled: "This order was cancelled, so there's nothing to pay.",
    expired: "This payment link has expired. Please contact the shop.",
  };
  throw new HttpError(409, messages[state], { code: `ORDER_${state.toUpperCase()}` });
}

/** Everything the public pay page shows — nothing internal (no ids, phone numbers or addresses). */
export async function getPayPage(token: string, now = new Date()): Promise<PublicPayDTO> {
  const order = await orderByToken(token);
  const [seller, settings, proofs] = await Promise.all([
    User.findById(order.sellerId, { businessName: 1, businessProfile: 1 }).lean(),
    loadPaymentSettings(order.sellerId),
    Payment.find({ orderId: order._id, sellerId: order.sellerId, proof: { $ne: null }, provider: "manual" }).sort({ createdAt: -1 }).limit(10).lean<IPayment[]>(),
  ]);
  const state = payPageState(order, now);
  const pending = proofs.filter((p) => p.status === "submitted").length;
  return {
    state,
    shop: {
      name: seller?.businessName || "Shop",
      logoUrl: seller?.businessProfile?.logoFileId ? fileUrl(seller.businessProfile.logoFileId) : null,
      phone: seller?.businessProfile?.contactPhone ?? null,
    },
    order: {
      number: order.orderNumber,
      placedAt: new Date(order.createdAt).toISOString(),
      customerFirstName: (order.customerSnapshot?.name ?? "").trim().split(/\s+/)[0] ?? "",
      items: (order.items ?? [])
        // `quantity` is already net of partial cancellations (cancelledQuantity is history only).
        .map((i) => ({ name: itemLabel(i), quantity: i.quantity, lineTotal: i.unitPrice * i.quantity, imageUrl: i.imageFileId ? fileUrl(i.imageFileId) : null }))
        .filter((i) => i.quantity > 0),
      subtotal: order.subtotal,
      shippingFee: order.shippingFee ?? 0,
      discount: order.discount ?? 0,
      codFee: order.codFee ?? 0,
      total: order.total,
      amountPaid: order.amountPaid ?? 0,
      amountDue: dueOf(order),
      cashOnDelivery: order.paymentMethod === "cod",
    },
    methods: state === "payable" ? customerMethods(settings) : [],
    instructions: settings.instructions ?? null,
    proofs: proofs.map((p) => ({
      amount: p.claimedAmount ?? p.amount,
      method: p.method,
      status: p.status === "verified" ? "approved" : p.status === "rejected" ? "rejected" : "checking",
      submittedAt: new Date(p.proof?.uploadedAt ?? p.createdAt).toISOString(),
      rejectionReason: p.status === "rejected" ? p.rejectionReason ?? null : null,
    })),
    canUpload: state === "payable" && pending < MAX_PENDING_PROOFS,
    trackUrl: `/track/${order.publicToken}`,
  };
}

/**
 * A customer's bank / wallet transfer screenshot → Payment `submitted` (waiting for the seller).
 * `rawInput` = form fields (method, amount, reference, senderName); `file` = the image (JPG/PNG/WEBP
 * ≤ 5 MB). Rate-limited per order and per IP; the image is stored privately (seller + admin only).
 */
export async function submitProof(
  token: string,
  rawInput: unknown,
  upload: FormDataEntryValue | null,
  meta: { ip: string }
): Promise<PublicPayDTO> {
  const order = await orderByToken(token);
  // Count every attempt (even invalid ones) before doing any work with the upload.
  await enforceRateLimit(`payproof:ip:${meta.ip}`, PROOF_LIMITS.perIpPerHour, 3600, "Too many uploads. Please try again in an hour.");
  await enforceRateLimit(`payproof:order:${order._id.toString()}`, PROOF_LIMITS.perOrderPerHour, 3600, "Too many uploads for this order. Please try again in an hour.");
  assertPayable(order);
  const input: ProofUploadInput = proofUploadSchema.parse(rawInput);
  const image = await readImageUpload(upload, MAX_IMAGE_BYTES);

  const settings = await loadPaymentSettings(order.sellerId);
  const offered = customerMethods(settings).some((m) => m.kind === "manual" && m.method === input.method);
  if (!offered) throw new HttpError(400, `${PAYMENT_METHOD_LABELS[input.method]} isn't accepted by this shop`, { code: "METHOD_NOT_ACCEPTED", errors: { method: ["Choose one of the shop's payment methods"] } });

  const pending = await Payment.countDocuments({ orderId: order._id, sellerId: order.sellerId, status: "submitted" });
  if (pending >= MAX_PENDING_PROOFS) throw conflict("The shop is still checking your earlier screenshots. Please wait for them first.", "TOO_MANY_PENDING");

  const file = await saveFile(image.buffer, { filename: `proof-${order.orderNumber}-${image.filename}`, contentType: image.contentType, sellerId: order.sellerId, visibility: "private" });
  const now = new Date();
  try {
    await runInTransaction(async (session) => {
      await Payment.create(
        [
          {
            sellerId: order.sellerId,
            orderId: order._id,
            customerId: order.customerId ?? null,
            method: input.method,
            provider: "manual",
            amount: input.amount,
            claimedAmount: input.amount,
            expectedAmount: dueOf(order),
            status: "submitted",
            proof: { fileId: file.id, reference: input.reference ?? null, senderName: input.senderName ?? null, uploadedAt: now },
            auditLog: [auditEntry(CUSTOMER, "payment.proof_submitted")],
          },
        ],
        { session }
      );
      await Order.updateOne(
        { _id: order._id },
        { $push: { auditLog: auditEntry(CUSTOMER, "payment.proof_submitted", undefined, `Customer sent a ${PAYMENT_METHOD_LABELS[input.method]} screenshot for ${formatRs(input.amount)}`) } },
        { session }
      );
      await Notification.create(
        [
          {
            sellerId: order.sellerId,
            type: "payment_proof",
            severity: "info",
            title: `Payment screenshot for ${order.orderNumber}`,
            body: `${order.customerSnapshot?.name ?? "A customer"} says they sent ${formatRs(input.amount)} by ${PAYMENT_METHOD_LABELS[input.method]}. Please check and approve.`,
            link: "/dashboard/payments?tab=proofs",
            data: { orderId: order._id.toString() },
          },
        ],
        { session }
      );
    });
  } catch (error) {
    await deleteFile(file.id).catch(() => undefined);
    throw error;
  }
  return getPayPage(token);
}

/** Our transaction reference: 20 upper-case alphanumerics max (JazzCash pp_TxnRefNo limit). */
export function newPaymentRef(now = new Date()): string {
  return `KRB${now.getTime().toString(36).toUpperCase()}${randomBytes(4).toString("hex").toUpperCase()}`.slice(0, 20);
}

/** Starts an online payment for the amount still due. */
export async function startCheckout(token: string, method: GatewayMethod, meta: { ip: string; baseUrl: string }): Promise<CheckoutStartDTO> {
  const order = await orderByToken(token);
  await enforceRateLimit(`paycheckout:ip:${meta.ip}`, CHECKOUT_LIMITS.perIpPerHour, 3600, "Too many attempts. Please try again in an hour.");
  await enforceRateLimit(`paycheckout:order:${order._id.toString()}`, CHECKOUT_LIMITS.perOrderPerHour, 3600, "Too many attempts for this order. Please try again later.");
  assertPayable(order);

  const settings = await loadPaymentSettings(order.sellerId);
  const offered = customerMethods(settings).some((m) => m.kind === "online" && m.method === method);
  const gatewayName = offered ? gatewayFor(method) : null;
  if (!gatewayName) throw new HttpError(400, `Online ${PAYMENT_METHOD_LABELS[method]} isn't available for this shop`, { code: "METHOD_NOT_ACCEPTED" });

  const seller = await User.findById(order.sellerId, { businessName: 1 }).lean();
  const amount = dueOf(order);
  const ref = newPaymentRef();
  const payment = await Payment.create({
    sellerId: order.sellerId,
    orderId: order._id,
    customerId: order.customerId ?? null,
    method,
    provider: gatewayName,
    amount,
    expectedAmount: amount,
    status: "pending",
    providerRef: ref,
    auditLog: [auditEntry(CUSTOMER, "payment.checkout_started")],
  });

  try {
    const result = await getGateway(gatewayName).createCheckout(
      {
        ref,
        orderNumber: order.orderNumber,
        businessName: seller?.businessName || "Karobar shop",
        description: `Order ${order.orderNumber}`,
        payPageUrl: `${meta.baseUrl}/pay/${token}`,
        baseUrl: meta.baseUrl,
        customerEmail: order.customerSnapshot?.email ?? null,
      },
      amount
    );
    await Payment.updateOne({ _id: payment._id }, { $set: { raw: { gatewayId: result.gatewayId ?? null } } });
    return { ...(result.redirectUrl ? { redirectUrl: result.redirectUrl } : {}), ...(result.formPost ? { formPost: result.formPost } : {}) };
  } catch (error) {
    await Payment.updateOne({ _id: payment._id }, { $set: { status: "failed", rejectionReason: "Checkout could not start" } });
    throw error;
  }
}

export interface CallbackOutcome {
  status: "paid" | "failed" | "ignored" | "duplicate";
  /** Pay page to send the customer back to (browser callbacks). */
  payPath: string | null;
}

/**
 * Verifies a gateway callback and applies it once: `paid` → `recordPayment` (verifies the
 * Payment, updates the order, writes `prepaid_received`); `failed` → Payment `failed`. A repeat
 * callback for a payment that's no longer pending changes nothing (`duplicate`).
 */
export async function handleGatewayCallback(provider: GatewayName, payload: CallbackPayload): Promise<CallbackOutcome> {
  await connectDB();
  const result = await getGateway(provider).verifyCallback(payload);
  if (!result) return { status: "ignored", payPath: null };

  const payment = await Payment.findOne({ provider, providerRef: result.ref }).lean<IPayment>();
  if (!payment) throw notFound("Unknown payment");
  const order = await Order.findById(payment.orderId, { publicToken: 1 }).lean<Pick<IOrder, "_id" | "publicToken">>();
  const payPath = order ? `/pay/${order.publicToken}` : null;
  if (payment.status !== "pending") return { status: "duplicate", payPath };

  const raw = { ...(payment.raw as Record<string, unknown> | undefined), ...result.raw, gatewayTxnId: result.gatewayTxnId ?? null };
  if (result.outcome === "failed") {
    await Payment.updateOne(
      { _id: payment._id, status: "pending" },
      { $set: { status: "failed", raw, rejectionReason: "Payment was not completed" }, $push: { auditLog: auditEntry(SYSTEM, "payment.failed") } }
    );
    return { status: "failed", payPath };
  }

  try {
    await recordPayment(
      payment.sellerId,
      payment.orderId,
      { amount: result.amount ?? payment.amount, method: payment.method, reference: result.gatewayTxnId ?? result.ref, provider },
      SYSTEM,
      { paymentId: payment._id, raw }
    );
  } catch (error) {
    // A concurrent duplicate callback won the race: same outcome, nothing more to do.
    if (error instanceof HttpError && error.code === "ALREADY_REVIEWED") return { status: "duplicate", payPath };
    throw error;
  }
  return { status: "paid", payPath };
}
