/**
 * Public order tracking page (`/track/[token]`, no login). Shows plain-words status, items,
 * courier, a masked address and the seller's WhatsApp. After delivery, inside the return window,
 * the customer can ask for a return / report a problem — after confirming the order's phone
 * with an OTP (so a stranger with the link can't). Only safe fields leave this module.
 */
import { Types } from "mongoose";

import { COURIER_INFO, courierName, type ShipmentStatus } from "@/constants/couriers";
import { ORDER_STATUS_LABELS } from "@/constants/orders";
import { PAYMENT_METHOD_LABELS } from "@/constants/payments";
import { RETURN_REASON_LABELS, type ReturnReason } from "@/constants/returns";
import { HttpError, badRequest, notFound } from "@/lib/api";
import type { Actor } from "@/lib/audit";
import { encrypt, hmac, safeEqual } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { readImageUpload, saveFile } from "@/lib/storage";
import { Order, type IOrder } from "@/models/Order";
import { ReturnRequest, type IReturnRequest } from "@/models/ReturnRequest";
import { Shipment, type IShipment } from "@/models/Shipment";
import { User } from "@/models/User";
import type { TrackDTO, TrackRequestDTO, TrackStepDTO } from "@/types/returns";
import { escalateSchema, notReceivedSchema, publicReturnSchema, replySchema, type PublicReturnInput } from "@/validators/returns";

import { consumeOtp, issueOtp } from "../otp";
import { runInTransaction } from "../inventory/transaction";
import { formatDate, itemLabel } from "../orders/format";
import { payPageState } from "../payments/public";
import { recomputeRisk } from "../risk";

import { audit, iso, itemsValue, orderPhone, toActorDoc } from "./common";
import { notifySeller } from "./notify";
import { loadPolicy, returnShippingPayerFor, SELLER_FAULT_REASONS, type EffectivePolicy } from "./policy";

export const TRACK_SESSION_COOKIE = "karobar_track";
export const TRACK_SESSION_TTL_SECONDS = 30 * 60;
/** "Delivered but not received" can be reported for at least this many days after delivery. */
export const NOT_RECEIVED_DAYS = 14;
export const MAX_RETURN_PHOTOS = 5;
/** A customer can escalate an unanswered request after this long. */
export const ESCALATE_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

/** Per IP page views; per order OTP sends and submissions. */
export const TRACK_LIMITS = {
  viewPerIp: { limit: 120, windowSeconds: 10 * 60 },
  otpPerOrder: { limit: 5, windowSeconds: 60 * 60 },
  submitPerOrder: { limit: 6, windowSeconds: 24 * 60 * 60 },
  submitPerIp: { limit: 20, windowSeconds: 24 * 60 * 60 },
};

const DAY = 24 * 60 * 60 * 1000;
const OPEN_REQUEST: IReturnRequest["status"][] = ["requested", "approved", "partially_approved", "received", "escalated"];

// ---------------------------------------------------------------------------
// Loading + session
// ---------------------------------------------------------------------------

async function loadByToken(token: string): Promise<IOrder> {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) throw notFound("We couldn't find this order. Please check the link.");
  await connectDB();
  const order = await Order.findOne({ publicToken: token }).lean<IOrder>();
  if (!order) throw notFound("We couldn't find this order. Please check the link.");
  return order;
}

/** Signed `orderId.expiry.signature` value for the OTP-verified cookie. */
export function signTrackSession(orderId: Types.ObjectId | string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + TRACK_SESSION_TTL_SECONDS;
  const payload = `${orderId.toString()}.${exp}`;
  return `${payload}.${hmac(payload, "track-session")}`;
}

export function verifyTrackSession(value: string | null | undefined, orderId: Types.ObjectId | string, now = Date.now()): boolean {
  if (!value) return false;
  const [id, exp, sig] = value.split(".");
  if (!id || !exp || !sig || id !== orderId.toString()) return false;
  if (Number(exp) * 1000 < now) return false;
  return safeEqual(sig, hmac(`${id}.${exp}`, "track-session"));
}

export async function isTrackSessionValid(token: string, cookieValue: string | null | undefined): Promise<boolean> {
  const order = await loadByToken(token);
  return verifyTrackSession(cookieValue, order._id);
}

function requireVerified(order: IOrder, cookieValue: string | null | undefined) {
  if (!verifyTrackSession(cookieValue, order._id)) {
    throw new HttpError(401, "Please confirm your phone number first — we'll send you a code.", { code: "OTP_REQUIRED" });
  }
}

// ---------------------------------------------------------------------------
// Masking / plain words
// ---------------------------------------------------------------------------

export function maskPhone(e164: string | null): string {
  if (!e164) return "";
  const local = e164.startsWith("+92") ? `0${e164.slice(3)}` : e164;
  return `${local.slice(0, 4)} •••• ${local.slice(-3)}`;
}

/** "House 5, Street 2" → "Hous•••• (hidden)" — enough for the customer to recognise it. */
export function maskLine(line: string): string {
  const clean = line.trim();
  if (clean.length <= 4) return "••••";
  return `${clean.slice(0, 4)}••••`;
}

const STATUS_COPY: Record<IOrder["status"], { title: string; text: string }> = {
  pending: { title: "Order received", text: "The seller will call or message you to confirm it soon." },
  confirmed: { title: "Order confirmed", text: "The seller is getting your parcel ready." },
  processing: { title: "Being packed", text: "Your parcel is being packed and will go to the courier soon." },
  shipped: { title: "On the way", text: "Your parcel is with the courier. The rider will call before delivery." },
  delivered: { title: "Delivered", text: "Your parcel was delivered. Something wrong? You can tell the seller below." },
  cancelled: { title: "Cancelled", text: "This order was cancelled." },
  return_initiated: { title: "Return in progress", text: "The parcel is on its way back to the seller." },
  returned: { title: "Returned", text: "The parcel is back with the seller." },
};

function steps(order: IOrder): TrackStepDTO[] {
  const at = (s: IOrder["status"]) => order.statusHistory?.find((h) => h.status === s)?.at ?? null;
  const base: { key: IOrder["status"]; label: string; hint: string; at: Date | null }[] = [
    { key: "pending", label: "Order placed", hint: "Order mil gaya", at: order.createdAt },
    { key: "confirmed", label: "Confirmed", hint: "Seller ne confirm kar diya", at: order.confirmedAt ?? at("confirmed") },
    { key: "shipped", label: "With the courier", hint: "Raste mein hai", at: order.shippedAt ?? at("shipped") },
    { key: "delivered", label: "Delivered", hint: "Aap tak pohanch gaya", at: order.deliveredAt ?? at("delivered") },
  ];
  if (order.status === "cancelled") {
    const done = base.filter((s) => s.key === "pending" || s.at);
    return [
      ...done.map((s) => ({ key: s.key, label: s.label, hint: s.hint, at: iso(s.at), state: "done" as const })),
      { key: "cancelled", label: "Cancelled", hint: "Order cancel ho gaya", at: iso(order.cancelledAt), state: "problem" },
    ];
  }
  // Done up to the last step that happened; the next one is "current".
  const lastDone = base.reduce((last, step, idx) => (step.at ? idx : last), 0);
  const list: TrackStepDTO[] = base.map((s, idx) => ({
    key: s.key,
    label: s.label,
    hint: s.hint,
    at: iso(s.at),
    state: idx <= lastDone ? "done" : idx === lastDone + 1 ? "current" : "upcoming",
  }));
  if (order.status === "return_initiated" || order.status === "returned") {
    const fixed = list.map((s) => (s.at ? { ...s, state: "done" as const } : s)).filter((s) => s.key !== "delivered" || order.deliveredAt);
    fixed.push({
      key: "return_initiated",
      label: order.deliveredAt ? "Return started" : "Coming back to the seller",
      hint: "Wapis ja raha hai",
      at: iso(order.returnInitiatedAt),
      state: order.status === "returned" ? "done" : "current",
    });
    fixed.push({ key: "returned", label: "Back with the seller", hint: "Seller ko mil gaya", at: iso(order.returnedAt), state: order.status === "returned" ? "done" : "upcoming" });
    return fixed;
  }
  return list;
}

/** Courier updates in the customer's words — no courier codes, costs or internal notes. */
const PUBLIC_EVENT_TEXT: Partial<Record<ShipmentStatus, string>> = {
  booked: "Courier booked",
  pickup_scheduled: "Waiting for the courier to pick it up",
  picked_up: "Picked up by the courier",
  in_transit: "On the way to your city",
  out_for_delivery: "Out for delivery — the rider will call you",
  delivered: "Delivered",
  failed_attempt: "Delivery attempt didn't work out",
  ready_for_return: "Not delivered — the seller will contact you",
  returning: "Going back to the seller",
  returned: "Back with the seller",
  lost: "The courier is looking for your parcel",
};

export function publicTrackingEvents(s: Pick<IShipment, "trackingEvents"> | null | undefined): { at: string; text: string; location: string | null }[] {
  return [...(s?.trackingEvents ?? [])]
    .filter((e) => PUBLIC_EVENT_TEXT[e.status])
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .map((e) => ({ at: iso(e.at)!, text: PUBLIC_EVENT_TEXT[e.status]!, location: e.location ?? null }));
}

function shippingText(policy: EffectivePolicy): string {
  if (policy.returnShippingPaidBy === "seller") return "The seller pays the return delivery.";
  if (policy.returnShippingPaidBy === "customer") return "You pay the return delivery.";
  return "The seller pays the return delivery for wrong, damaged or missing items. For other reasons you pay it.";
}

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------

type Eligibility = { canRequest: boolean; blockedReason: string | null; windowEndsAt: Date | null; canReportNotReceived: boolean };

/** How many of each line can still go into a return request. */
export function returnableQuantities(order: IOrder, requests: IReturnRequest[]): Map<string, number> {
  const taken = new Map<string, number>();
  for (const r of requests) {
    if (r.isDispute || r.status === "rejected" || r.status === "cancelled") continue;
    for (const it of r.items) {
      const qty = it.approvedQuantity ?? it.quantity;
      taken.set(it.orderItemId.toString(), (taken.get(it.orderItemId.toString()) ?? 0) + qty);
    }
  }
  return new Map(order.items.map((line) => [line._id.toString(), Math.max(0, line.quantity - Math.max(taken.get(line._id.toString()) ?? 0, line.returnedQuantity ?? 0))]));
}

export function eligibility(order: IOrder, policy: EffectivePolicy, requests: IReturnRequest[], now = new Date()): Eligibility {
  const delivered = order.deliveredAt ? new Date(order.deliveredAt) : null;
  const windowEndsAt = delivered ? new Date(delivered.getTime() + policy.windowDays * DAY) : null;
  const openDispute = requests.some((r) => r.isDispute && OPEN_REQUEST.includes(r.status));
  const canReportNotReceived =
    order.status === "delivered" && Boolean(delivered) && now.getTime() <= delivered!.getTime() + Math.max(policy.windowDays, NOT_RECEIVED_DAYS) * DAY && !openDispute;

  let blockedReason: string | null = null;
  if (order.status === "cancelled") blockedReason = "This order was cancelled.";
  else if (!delivered) blockedReason = "You can ask for a return after your parcel is delivered.";
  else if (!policy.enabled) blockedReason = "This shop doesn't take return requests online. Please message the seller on WhatsApp.";
  else if (order.status === "returned") blockedReason = "This order was already returned to the seller.";
  else if (openDispute) blockedReason = "You reported that the parcel didn't arrive — the seller is looking into it.";
  else if (now > windowEndsAt!) blockedReason = `The ${policy.windowDays}-day return time ended on ${formatDate(windowEndsAt)}. Please message the seller if you still need help.`;
  else if ([...returnableQuantities(order, requests).values()].every((q) => q === 0)) blockedReason = "All items already have a return request.";
  return { canRequest: blockedReason === null, blockedReason, windowEndsAt, canReportNotReceived };
}

function requestMessage(r: IReturnRequest): { message: string | null; needsReply: boolean } {
  if (r.status === "requested" && r.infoRequest && !r.infoRequest.answeredAt) return { message: r.infoRequest.question, needsReply: true };
  if (r.status === "rejected") return { message: r.rejectionReason ?? null, needsReply: false };
  if (r.status === "escalated") return { message: "Karobar support is looking into this. We'll contact you by phone.", needsReply: false };
  if (["approved", "partially_approved"].includes(r.status)) return { message: r.instructions ?? null, needsReply: false };
  if (r.status === "received") return { message: "The seller received your parcel. Your refund is being sent.", needsReply: false };
  if (r.status === "requested") return { message: r.isDispute ? "The seller is checking with the courier." : "The seller will review your request soon.", needsReply: false };
  return { message: null, needsReply: false };
}

const REQUEST_STATUS_TEXT: Record<IReturnRequest["status"], string> = {
  requested: "Waiting for the seller",
  approved: "Approved",
  partially_approved: "Partly approved",
  rejected: "Not accepted",
  received: "Parcel received by seller",
  completed: "Done",
  cancelled: "Cancelled",
  escalated: "With Karobar support",
};

export function toTrackRequest(r: IReturnRequest): TrackRequestDTO {
  const { message, needsReply } = requestMessage(r);
  return {
    id: r._id.toString(),
    status: r.status,
    statusLabel: REQUEST_STATUS_TEXT[r.status],
    isDispute: Boolean(r.isDispute),
    reasonLabel: r.isDispute ? "Parcel not received" : RETURN_REASON_LABELS[r.reason],
    resolution: r.resolution,
    items: r.items.map((i) => ({ name: i.name, quantity: i.approvedQuantity ?? i.quantity })),
    message,
    needsReply,
    // Rejected, or no answer from the seller for 3 days → the customer can ask Karobar support.
    canEscalate: !r.escalation && (r.status === "rejected" || (r.status === "requested" && Date.now() - new Date(r.createdAt).getTime() > ESCALATE_AFTER_MS)),
    escalated: Boolean(r.escalation),
    createdAt: iso(r.createdAt)!,
    updatedAt: iso(r.updatedAt)!,
  };
}

export async function getTrackView(token: string, options: { sessionCookie?: string | null; ip?: string | null; now?: Date } = {}): Promise<TrackDTO> {
  await connectDB();
  await enforceRateLimit(`track-view:ip:${options.ip ?? "unknown"}`, TRACK_LIMITS.viewPerIp.limit, TRACK_LIMITS.viewPerIp.windowSeconds, "Too many requests. Please wait a few minutes.");
  const order = await loadByToken(token);
  const [policy, requests, seller] = await Promise.all([
    loadPolicy(order.sellerId),
    ReturnRequest.find({ orderId: order._id, sellerId: order.sellerId }).sort({ createdAt: -1 }).lean<IReturnRequest[]>(),
    User.findById(order.sellerId, { businessName: 1, fullName: 1, phoneNumber: 1, "businessProfile.contactPhone": 1, "businessProfile.logoFileId": 1 }).lean(),
  ]);
  const elig = eligibility(order, policy, requests, options.now);
  const returnable = returnableQuantities(order, requests);
  const copy = STATUS_COPY[order.status];
  const contact = seller?.businessProfile?.contactPhone || seller?.phoneNumber || null;
  const waText = encodeURIComponent(`Assalam o Alaikum, I have a question about my order ${order.orderNumber}.`);

  // The parcel's real courier updates (current booking, else the last one that wasn't cancelled).
  const shipment = await Shipment.findOne(
    { orderId: order._id, sellerId: order.sellerId, ...(order.shipmentId ? { _id: order.shipmentId } : { status: { $ne: "cancelled" } }) },
    { courier: 1, trackingNumber: 1, trackingEvents: 1, provider: 1 }
  )
    .sort({ createdAt: -1 })
    .lean<IShipment>();
  const courierCode = order.courier ?? shipment?.courier ?? null;
  const trackingNumber = order.trackingNumber ?? shipment?.trackingNumber ?? null;
  const courier = courierCode
    ? {
        name: courierName(courierCode),
        trackingNumber,
        website: COURIER_INFO[courierCode]?.website ?? null,
        events: publicTrackingEvents(shipment),
        testMode: shipment?.provider === "mock",
      }
    : trackingNumber
      ? { name: "Courier", trackingNumber, website: null, events: publicTrackingEvents(shipment), testMode: false }
      : null;
  // Money still due on a prepaid order → link to the pay page (same public token).
  const due = Math.max(0, order.total - (order.amountPaid ?? 0));
  const payment = order.paymentMethod !== "cod" && payPageState(order, options.now) === "payable" && due > 0 ? { due, payUrl: `/pay/${order.publicToken}` } : null;

  return {
    orderNumber: order.orderNumber,
    status: order.status,
    statusTitle: copy.title,
    statusText:
      order.status === "shipped" && courier
        ? `Your parcel is with ${courier.name}. The rider will call before delivery.`
        : order.status === "delivered" && order.deliveredAt
          ? `Delivered on ${formatDate(order.deliveredAt)}. Something wrong? You can tell the seller below.`
          : order.status === "return_initiated" && !order.deliveredAt
            ? "The parcel wasn't delivered and is going back to the seller."
            : copy.text || ORDER_STATUS_LABELS[order.status],
    placedAt: iso(order.createdAt)!,
    deliveredAt: iso(order.deliveredAt),
    steps: steps(order),
    items: order.items.map((i) => ({
      id: i._id.toString(),
      name: i.name,
      options: (i.variantSelection ?? []).map((v) => `${v.name}: ${v.option}`).join(" · "),
      quantity: i.quantity,
      returnableQuantity: elig.canRequest ? (returnable.get(i._id.toString()) ?? 0) : 0,
      unitPrice: i.unitPrice,
      imageUrl: i.imageFileId ? `/api/files/${i.imageFileId.toString()}` : null,
    })),
    total: order.total,
    paymentLabel: order.paymentMethod === "cod" ? "Cash on delivery" : PAYMENT_METHOD_LABELS[order.paymentMethod],
    payment,
    courier,
    address: { area: order.shippingAddress?.area ?? null, city: order.shippingAddress?.city ?? "", line: maskLine(order.shippingAddress?.line1 ?? "") },
    customerFirstName: (order.customerSnapshot?.name ?? "").trim().split(/\s+/)[0] ?? "",
    phoneMasked: maskPhone(orderPhone(order)),
    seller: {
      name: seller?.businessName || seller?.fullName || "The seller",
      whatsappUrl: contact ? `https://wa.me/${contact.replace(/^\+/, "").replace(/\D/g, "")}?text=${waText}` : null,
      logoUrl: seller?.businessProfile?.logoFileId ? `/api/files/${seller.businessProfile.logoFileId.toString()}` : null,
    },
    policy: {
      enabled: policy.enabled,
      windowDays: policy.windowDays,
      reasons: policy.allowedReasons.map((r) => ({ value: r, label: RETURN_REASON_LABELS[r] })),
      photoRequired: policy.requirePhotoProof,
      allowExchange: policy.allowExchange,
      returnShippingText: shippingText(policy),
      policyText: policy.policyText,
    },
    returns: {
      canRequest: elig.canRequest,
      blockedReason: elig.blockedReason,
      windowEndsAt: iso(elig.windowEndsAt),
      canReportNotReceived: elig.canReportNotReceived,
      needsRefundAccount: order.paymentMethod === "cod",
    },
    requests: requests.map(toTrackRequest),
    verified: verifyTrackSession(options.sessionCookie, order._id),
  };
}

// ---------------------------------------------------------------------------
// OTP
// ---------------------------------------------------------------------------

/** Sends a code to the order's phone. Rate limited per order (and per phone / IP by the OTP service). */
export async function startTrackOtp(token: string, options: { ip?: string | null } = {}) {
  const order = await loadByToken(token);
  const phone = orderPhone(order);
  if (!phone) throw new HttpError(409, "This order has no phone number. Please message the seller on WhatsApp.", { code: "NO_PHONE" });
  await enforceRateLimit(`track-otp:${order._id.toString()}`, TRACK_LIMITS.otpPerOrder.limit, TRACK_LIMITS.otpPerOrder.windowSeconds, "Too many codes for this order. Please try again in an hour.");
  const issued = await issueOtp(phone, "verify_phone", { ip: options.ip });
  return { sentTo: maskPhone(phone), expiresInSeconds: issued.expiresInSeconds, ...(issued.devCode ? { devCode: issued.devCode } : {}) };
}

/** Checks the code; returns the signed cookie value for the verified session. */
export async function verifyTrackOtp(token: string, code: string, options: { ip?: string | null } = {}): Promise<{ session: string; maxAge: number }> {
  const order = await loadByToken(token);
  const phone = orderPhone(order);
  if (!phone) throw new HttpError(409, "This order has no phone number.", { code: "NO_PHONE" });
  await consumeOtp(phone, "verify_phone", code, { ip: options.ip });
  return { session: signTrackSession(order._id), maxAge: TRACK_SESSION_TTL_SECONDS };
}

// ---------------------------------------------------------------------------
// Customer actions (OTP-verified)
// ---------------------------------------------------------------------------

const customerActor = (order: IOrder): Actor => ({ type: "customer", id: order.customerId.toString(), name: order.customerSnapshot?.name });

async function savePhotos(order: IOrder, files: FormDataEntryValue[], field = "photos"): Promise<Types.ObjectId[]> {
  if (files.length > MAX_RETURN_PHOTOS) throw badRequest(`Add at most ${MAX_RETURN_PHOTOS} photos`, { [field]: [`At most ${MAX_RETURN_PHOTOS} photos`] }, "TOO_MANY_PHOTOS");
  const images = [];
  for (const file of files) images.push(await readImageUpload(file)); // validate all before saving any
  const ids: Types.ObjectId[] = [];
  for (const img of images) {
    const saved = await saveFile(img.buffer, { filename: img.filename, contentType: img.contentType, sellerId: order.sellerId, visibility: "private" });
    ids.push(new Types.ObjectId(saved.id));
  }
  return ids;
}

async function limitSubmissions(order: IOrder, ip?: string | null) {
  await enforceRateLimit(`track-submit:${order._id.toString()}`, TRACK_LIMITS.submitPerOrder.limit, TRACK_LIMITS.submitPerOrder.windowSeconds, "Too many requests for this order today. Please message the seller.");
  await enforceRateLimit(`track-submit:ip:${ip ?? "unknown"}`, TRACK_LIMITS.submitPerIp.limit, TRACK_LIMITS.submitPerIp.windowSeconds, "Too many requests from this network today.");
}

const typeFor = (reason: ReturnReason, resolution: PublicReturnInput["resolution"]) =>
  resolution === "exchange" ? ("exchange" as const) : reason === "wrong_item" ? ("wrong_item" as const) : reason === "damaged" ? ("damaged" as const) : ("return" as const);

/**
 * A return / problem report from the tracking page. Enforces: OTP session, return window, allowed
 * reasons, item quantities ≤ what is still returnable, photo proof (≤ 5) when the policy asks,
 * refund account for COD orders. Notifies the seller.
 */
export async function submitReturnRequest(
  token: string,
  input: PublicReturnInput,
  photos: FormDataEntryValue[],
  options: { sessionCookie?: string | null; ip?: string | null; now?: Date } = {}
): Promise<TrackRequestDTO> {
  const order = await loadByToken(token);
  requireVerified(order, options.sessionCookie);
  const data = publicReturnSchema.parse(input);

  const policy = await loadPolicy(order.sellerId);
  const requests = await ReturnRequest.find({ orderId: order._id, sellerId: order.sellerId }).lean<IReturnRequest[]>();
  const elig = eligibility(order, policy, requests, options.now);
  if (!elig.canRequest) throw new HttpError(409, elig.blockedReason!, { code: "RETURN_NOT_ALLOWED" });

  if (!policy.allowedReasons.includes(data.reason)) throw badRequest("Choose one of the listed reasons", { reason: ["Choose one of the listed reasons"] }, "VALIDATION_ERROR");
  const sellerFault = SELLER_FAULT_REASONS.includes(data.reason);
  if (data.resolution === "exchange" && !policy.allowExchange) throw badRequest("This shop doesn't offer exchanges", { resolution: ["Exchanges aren't offered"] }, "VALIDATION_ERROR");
  if (data.resolution === "replacement" && !policy.allowExchange && !sellerFault) {
    throw badRequest("A replacement is only possible for wrong, damaged or missing items", { resolution: ["Not available for this reason"] }, "VALIDATION_ERROR");
  }

  const returnable = returnableQuantities(order, requests);
  const wanted = new Map<string, number>();
  for (const it of data.items) wanted.set(it.orderItemId, (wanted.get(it.orderItemId) ?? 0) + it.quantity);
  const errors: Record<string, string[]> = {};
  data.items.forEach((it, index) => {
    const line = order.items.find((l) => l._id.toString() === it.orderItemId);
    if (!line) errors[`items.${index}.orderItemId`] = ["This item isn't in your order"];
    else if ((wanted.get(it.orderItemId) ?? 0) > (returnable.get(it.orderItemId) ?? 0)) {
      const left = returnable.get(it.orderItemId) ?? 0;
      errors[`items.${index}.quantity`] = [left === 0 ? `${line.name} already has a return request` : `You can return at most ${left} × ${line.name}`];
    }
  });
  if (Object.keys(errors).length) throw badRequest(Object.values(errors)[0][0], errors, "VALIDATION_ERROR");

  const photoRequired = policy.requirePhotoProof && data.reason !== "missing_item";
  if (photoRequired && photos.length === 0) throw badRequest("Please add at least one photo of the item", { photos: ["Add at least one photo"] }, "PHOTO_REQUIRED");
  if (order.paymentMethod === "cod" && data.resolution === "refund" && !data.refundAccount) {
    throw badRequest("Tell us where to send your refund", { refundAccount: ["Add your JazzCash, EasyPaisa or bank details"] }, "VALIDATION_ERROR");
  }
  // Counted once the request is valid, so a customer fixing typos isn't locked out.
  await limitSubmissions(order, options.ip);
  const photoIds = await savePhotos(order, photos);

  const actor = customerActor(order);
  const by = toActorDoc(actor);
  const now = options.now ?? new Date();
  const items = [...wanted.entries()].map(([orderItemId, quantity]) => {
    const line = order.items.find((l) => l._id.toString() === orderItemId)!;
    return { orderItemId: line._id, productId: line.productId, name: itemLabel(line), quantity, reason: data.reason };
  });
  const resolution = data.resolution === "replacement" ? "reship" : data.resolution;

  const created = await runInTransaction(async (session) => {
    const [req] = await ReturnRequest.create(
      [
        {
          sellerId: order.sellerId,
          orderId: order._id,
          customerId: order.customerId,
          type: typeFor(data.reason, data.resolution),
          reason: data.reason,
          description: data.description,
          items,
          photos: photoIds,
          status: "requested",
          resolution,
          requestedResolution: resolution,
          requestedAmount: itemsValue(order, items),
          returnShippingPaidBy: returnShippingPayerFor(policy, data.reason),
          refundAccount: data.refundAccount
            ? { method: data.refundAccount.method, accountTitle: data.refundAccount.accountTitle, accountNumber: encrypt(data.refundAccount.accountNumber), bankName: data.refundAccount.bankName ?? null }
            : null,
          requiresReturn: data.reason !== "missing_item",
          phoneVerifiedAt: now,
          statusHistory: [{ status: "requested", at: now, by }],
          auditLog: [audit(actor, "return.requested", undefined, RETURN_REASON_LABELS[data.reason])],
          requestedBy: by,
        },
      ],
      { session }
    );
    await Order.updateOne({ _id: order._id }, { $push: { auditLog: audit(actor, "return.requested", undefined, `${items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} — ${RETURN_REASON_LABELS[data.reason]}`) } }, { session });
    await notifySeller(
      order.sellerId,
      {
        title: `Return request — ${order.orderNumber}`,
        body: `${order.customerSnapshot?.name ?? "Customer"}: ${RETURN_REASON_LABELS[data.reason]} (${items.map((i) => `${i.quantity}× ${i.name}`).join(", ")})`,
        link: `/dashboard/returns/${req._id.toString()}`,
        data: { orderId: order._id.toString(), returnRequestId: req._id.toString() },
        dedupeKey: `return:${req._id.toString()}:requested`,
      },
      session
    );
    await recomputeRisk(order.sellerId, order.customerId, { session });
    return req.toObject();
  });
  return toTrackRequest(created);
}

/** "Delivered but not received": a dispute flagged to the seller; the order is marked disputed. */
export async function reportNotReceived(
  token: string,
  input: { description: string },
  options: { sessionCookie?: string | null; ip?: string | null; now?: Date } = {}
): Promise<TrackRequestDTO> {
  const order = await loadByToken(token);
  requireVerified(order, options.sessionCookie);
  const data = notReceivedSchema.parse(input);
  await limitSubmissions(order, options.ip);
  const policy = await loadPolicy(order.sellerId);
  const requests = await ReturnRequest.find({ orderId: order._id, sellerId: order.sellerId }).lean<IReturnRequest[]>();
  const elig = eligibility(order, policy, requests, options.now);
  if (!elig.canReportNotReceived) throw new HttpError(409, "This can't be reported for this order. Please message the seller on WhatsApp.", { code: "DISPUTE_NOT_ALLOWED" });

  const actor = customerActor(order);
  const by = toActorDoc(actor);
  const now = options.now ?? new Date();
  const created = await runInTransaction(async (session) => {
    const [req] = await ReturnRequest.create(
      [
        {
          sellerId: order.sellerId,
          orderId: order._id,
          customerId: order.customerId,
          type: "lost",
          reason: "other",
          description: data.description,
          items: order.items.map((l) => ({ orderItemId: l._id, productId: l.productId, name: itemLabel(l), quantity: l.quantity })),
          status: "requested",
          resolution: "refund",
          requestedResolution: "refund",
          requestedAmount: order.total,
          returnShippingPaidBy: "seller",
          isDispute: true,
          requiresReturn: false,
          phoneVerifiedAt: now,
          statusHistory: [{ status: "requested", at: now, by, note: "Parcel not received" }],
          auditLog: [audit(actor, "dispute.not_received", undefined, data.description)],
          requestedBy: by,
        },
      ],
      { session }
    );
    await Order.updateOne(
      { _id: order._id },
      { $set: { disputed: true }, $push: { auditLog: audit(actor, "dispute.not_received", undefined, `Customer says the parcel never arrived: ${data.description}`) } },
      { session }
    );
    await notifySeller(
      order.sellerId,
      {
        title: `Parcel not received — ${order.orderNumber}`,
        body: `${order.customerSnapshot?.name ?? "Customer"} says the courier marked it delivered but they didn't get it. Check with the courier and open a claim.`,
        link: `/dashboard/returns/${req._id.toString()}`,
        severity: "error",
        data: { orderId: order._id.toString(), returnRequestId: req._id.toString() },
        dedupeKey: `dispute:${req._id.toString()}`,
      },
      session
    );
    await recomputeRisk(order.sellerId, order.customerId, { session });
    return req.toObject();
  });
  return toTrackRequest(created);
}

async function loadOwnRequest(order: IOrder, requestId: string): Promise<IReturnRequest> {
  if (!/^[0-9a-f]{24}$/i.test(requestId)) throw notFound("Request not found");
  const req = await ReturnRequest.findOne({ _id: new Types.ObjectId(requestId), orderId: order._id, sellerId: order.sellerId }).lean<IReturnRequest>();
  if (!req) throw notFound("Request not found");
  return req;
}

/** The customer answers the seller's "more info" question (text + up to 5 photos). */
export async function replyToRequest(
  token: string,
  requestId: string,
  input: { text: string },
  photos: FormDataEntryValue[],
  options: { sessionCookie?: string | null; ip?: string | null } = {}
): Promise<TrackRequestDTO> {
  const order = await loadByToken(token);
  requireVerified(order, options.sessionCookie);
  const data = replySchema.parse(input);
  await limitSubmissions(order, options.ip);
  const req = await loadOwnRequest(order, requestId);
  if (req.status !== "requested" || !req.infoRequest || req.infoRequest.answeredAt) throw new HttpError(409, "The seller isn't waiting for a reply.", { code: "NO_QUESTION" });
  const photoIds = await savePhotos(order, photos);
  const actor = customerActor(order);
  const updated = await ReturnRequest.findOneAndUpdate(
    { _id: req._id, "infoRequest.answeredAt": null },
    {
      $set: { "infoRequest.answer": data.text, "infoRequest.answeredAt": new Date() },
      $push: { "infoRequest.photos": { $each: photoIds }, auditLog: audit(actor, "return.info_answered", undefined, data.text.slice(0, 140)) },
    },
    { returnDocument: "after" }
  ).lean<IReturnRequest>();
  if (!updated) throw new HttpError(409, "You already replied.", { code: "NO_QUESTION" });
  await notifySeller(order.sellerId, {
    title: `Customer replied — ${order.orderNumber}`,
    body: data.text.slice(0, 300),
    link: `/dashboard/returns/${req._id.toString()}`,
    severity: "info",
    data: { returnRequestId: req._id.toString() },
  });
  return toTrackRequest(updated);
}

/** The customer asks Karobar support to step in (dispute escalation, visible to admins). */
export async function customerEscalate(token: string, requestId: string, input: { reason: string }, options: { sessionCookie?: string | null; ip?: string | null } = {}): Promise<TrackRequestDTO> {
  const order = await loadByToken(token);
  requireVerified(order, options.sessionCookie);
  const data = escalateSchema.parse(input);
  await limitSubmissions(order, options.ip);
  const req = await loadOwnRequest(order, requestId);
  if (!toTrackRequest(req).canEscalate) throw new HttpError(409, "This request can't be sent to support.", { code: "CANNOT_ESCALATE" });
  const actor = customerActor(order);
  const updated = await runInTransaction(async (session) => {
    const doc = await ReturnRequest.findOneAndUpdate(
      { _id: req._id, status: req.status, escalation: null },
      {
        $set: { status: "escalated", escalation: { at: new Date(), reason: `Customer: ${data.reason}`, resolvedAt: null, resolution: null } },
        $push: { statusHistory: { status: "escalated", at: new Date(), by: toActorDoc(actor), note: data.reason }, auditLog: audit(actor, "return.escalated", undefined, data.reason) },
      },
      { session, returnDocument: "after" }
    ).lean<IReturnRequest>();
    if (!doc) throw new HttpError(409, "This request was just changed. Please refresh.", { code: "CANNOT_ESCALATE" });
    await Order.updateOne({ _id: order._id }, { $set: { disputed: true }, $push: { auditLog: audit(actor, "return.escalated", undefined, data.reason) } }, { session });
    await notifySeller(
      order.sellerId,
      { title: `Sent to Karobar support — ${order.orderNumber}`, body: data.reason, link: `/dashboard/returns/${req._id.toString()}`, severity: "error", data: { returnRequestId: req._id.toString() } },
      session
    );
    return doc;
  });
  return toTrackRequest(updated);
}
