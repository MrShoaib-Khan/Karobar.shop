import { Types } from "mongoose";
import { afterEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { HttpError, zodFieldErrors } from "@/lib/api";
import { isEncrypted } from "@/lib/crypto";
import { clearSmsOutbox, smsOutbox } from "@/lib/sms";
import { Claim } from "@/models/Claim";
import { Customer } from "@/models/Customer";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { Refund } from "@/models/Refund";
import { ReturnPolicy } from "@/models/ReturnPolicy";
import { ReturnRequest } from "@/models/ReturnRequest";
import { User } from "@/models/User";

import { createOrder, transitionOrder } from "../orders";
import { partialCancelOrder } from "../orders/partial-cancel";
import { makeProduct, orderInput } from "../orders/test-fixtures";
import { completeRefund, createRefund, failRefund } from "../refunds";
import { cancelOrderWithRefund } from "../refunds/cancel";
import { getCustomerRisk, markFakeOrder, recomputeRisk, scoreRisk } from "../risk";

import {
  approveReturn,
  createClaim,
  escalateReturn,
  fileClaim,
  getOrderReturns,
  getReturn,
  getReturnPolicy,
  listReturns,
  receiveReturn,
  rejectReturn,
  requestMoreInfo,
  resolveClaim,
  signTrackSession,
  submitReturnRequest,
  reportNotReceived,
  replyToRequest,
  updateReturnPolicy,
} from "./index";
import { placeOrder, pngFile, setupSeller, uniquePhone } from "./test-fixtures";

async function expectHttpError(promise: Promise<unknown>, status: number, code?: string): Promise<HttpError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e
  );
  if (error instanceof ZodError && status === 400) return new HttpError(400, error.message, { code: "VALIDATION_ERROR", errors: zodFieldErrors(error) });
  expect(error).toBeInstanceOf(HttpError);
  const http = error as HttpError;
  expect(http.status).toBe(status);
  if (code) expect(http.code).toBe(code);
  return http;
}

const tokenOf = async (orderId: string) => (await Order.findById(orderId).lean())!.publicToken;
const stockOf = async (id: unknown) => (await Product.findById(id).lean())!.stockQuantity;

/** Submits a return from the tracking page as the verified customer. */
async function customerReturn(orderId: string, body: Parameters<typeof submitReturnRequest>[1], photos = [pngFile()]) {
  const token = await tokenOf(orderId);
  return submitReturnRequest(token, body, photos, { sessionCookie: signTrackSession(orderId), ip: `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
}

const itemsOf = async (orderId: string) => (await Order.findById(orderId).lean())!.items;

afterEach(() => clearSmsOutbox());

// ---------------------------------------------------------------------------

describe("return policy", () => {
  it("has blueprint defaults and saves changes per seller", async () => {
    const { sellerId } = await setupSeller();
    const other = await setupSeller();
    const defaults = await getReturnPolicy(sellerId);
    expect(defaults).toMatchObject({
      enabled: true,
      windowDays: 7,
      requirePhotoProof: true,
      refundMethod: "original_payment",
      allowExchange: true,
      prepaidRiskLevel: "off",
      allowedReasons: ["wrong_item", "damaged", "not_as_described", "changed_mind", "missing_item"],
    });
    expect(await ReturnPolicy.countDocuments({ sellerId })).toBe(0);

    const saved = await updateReturnPolicy(sellerId, { windowDays: 14, returnShippingPaidBy: "customer", allowedReasons: ["damaged", "damaged", "wrong_item"], refundMethod: "store_credit" });
    expect(saved).toMatchObject({ windowDays: 14, returnShippingPaidBy: "customer", allowedReasons: ["damaged", "wrong_item"], refundMethod: "store_credit", requirePhotoProof: true });
    expect(await ReturnPolicy.countDocuments({ sellerId })).toBe(1);
    expect((await getReturnPolicy(other.sellerId)).windowDays).toBe(7);
  });

  it("rejects invalid values", async () => {
    const { sellerId } = await setupSeller();
    await expect(updateReturnPolicy(sellerId, { windowDays: 120 })).rejects.toThrow();
    await expect(updateReturnPolicy(sellerId, { allowedReasons: [] })).rejects.toThrow();
    await expect(updateReturnPolicy(sellerId, { refundMethod: "bitcoin" as never })).rejects.toThrow();
  });
});

describe("customer return requests", () => {
  it("creates an item-level request with photos and an encrypted refund account, and notifies the seller", async () => {
    const { sellerId } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const req = await customerReturn(order.id, {
      items: [{ orderItemId: order.items[0].id, quantity: 1 }],
      reason: "damaged",
      description: "Stitching torn",
      resolution: "refund",
      refundAccount: { method: "jazzcash", accountTitle: "Sana Malik", accountNumber: "0300-1234567" },
    });
    expect(req).toMatchObject({ status: "requested", reasonLabel: "Item arrived damaged", items: [{ name: "Lawn suit", quantity: 1 }] });

    const doc = (await ReturnRequest.findById(req.id).lean())!;
    expect(doc.photos).toHaveLength(1);
    expect(doc.requestedAmount).toBe(3000);
    expect(doc.returnShippingPaidBy).toBe("seller"); // damaged = seller's cost
    expect(isEncrypted(doc.refundAccount!.accountNumber)).toBe(true);
    expect(doc.phoneVerifiedAt).toBeTruthy();
    expect(await Notification.countDocuments({ sellerId, type: "return_requested" })).toBe(1);

    const detail = await getReturn(sellerId, req.id);
    expect(detail.refundAccount?.accountNumber).toBe("03001234567");
  });

  it("needs the OTP session", async () => {
    const { sellerId } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const token = await tokenOf(order.id);
    const body = { items: [{ orderItemId: order.items[0].id, quantity: 1 }], reason: "damaged" as const, resolution: "refund" as const };
    await expectHttpError(submitReturnRequest(token, body, [pngFile()], {}), 401, "OTP_REQUIRED");
    await expectHttpError(submitReturnRequest(token, body, [pngFile()], { sessionCookie: signTrackSession(new Types.ObjectId()) }), 401, "OTP_REQUIRED");
    await expectHttpError(submitReturnRequest(token, body, [pngFile()], { sessionCookie: signTrackSession(order.id, Date.now() - 60 * 60 * 1000) }), 401, "OTP_REQUIRED");
  });

  it("enforces the return window from delivery and needs a delivered order", async () => {
    const { sellerId } = await setupSeller();
    const shipped = await placeOrder(sellerId, { upTo: "shipped" });
    const body = (id: string) => ({ items: [{ orderItemId: id, quantity: 1 }], reason: "damaged" as const, resolution: "refund" as const, refundAccount: { method: "easypaisa" as const, accountTitle: "Sana", accountNumber: "03001234567" } });
    const e1 = await expectHttpError(customerReturn(shipped.order.id, body(shipped.order.items[0].id)), 409, "RETURN_NOT_ALLOWED");
    expect(e1.message).toMatch(/after your parcel is delivered/);

    const old = await placeOrder(sellerId, { deliveredAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) });
    const e2 = await expectHttpError(customerReturn(old.order.id, body(old.order.items[0].id)), 409, "RETURN_NOT_ALLOWED");
    expect(e2.message).toMatch(/7-day return time ended/);

    await updateReturnPolicy(sellerId, { windowDays: 10 });
    await expect(customerReturn(old.order.id, body(old.order.items[0].id))).resolves.toMatchObject({ status: "requested" });
  });

  it("requires photos when the policy says so (not for a missing item), at most 5", async () => {
    const { sellerId } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const base = { items: [{ orderItemId: order.items[0].id, quantity: 1 }], resolution: "replacement" as const };
    await expectHttpError(customerReturn(order.id, { ...base, reason: "damaged" }, []), 400, "PHOTO_REQUIRED");
    const six = Array.from({ length: 6 }, (_, i) => pngFile(`p${i}.png`));
    await expectHttpError(customerReturn(order.id, { ...base, reason: "damaged" }, six), 400, "TOO_MANY_PHOTOS");
    const fake = new File([Buffer.from("not an image")], "x.png", { type: "image/png" });
    await expectHttpError(customerReturn(order.id, { ...base, reason: "damaged" }, [fake]), 400, "INVALID_IMAGE_TYPE");
    await expect(customerReturn(order.id, { ...base, reason: "missing_item" }, [])).resolves.toMatchObject({ status: "requested" });

    await updateReturnPolicy(sellerId, { requirePhotoProof: false });
    await expect(customerReturn(order.id, { items: [{ orderItemId: order.items[1].id, quantity: 1 }], reason: "wrong_item", resolution: "replacement" }, [])).resolves.toBeTruthy();
  });

  it("item quantities can't exceed what was delivered or already requested", async () => {
    const { sellerId } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const suit = order.items[0].id; // quantity 2
    const req = (quantity: number) => ({ items: [{ orderItemId: suit, quantity }], reason: "wrong_item" as const, resolution: "replacement" as const });
    const e = await expectHttpError(customerReturn(order.id, req(3)), 400, "VALIDATION_ERROR");
    expect(e.errors?.["items.0.quantity"]?.[0]).toMatch(/at most 2/);
    await expectHttpError(customerReturn(order.id, { ...req(1), items: [{ orderItemId: suit, quantity: 1 }, { orderItemId: suit, quantity: 2 }] }), 400, "VALIDATION_ERROR");
    await expectHttpError(customerReturn(order.id, { ...req(1), items: [{ orderItemId: new Types.ObjectId().toString(), quantity: 1 }] }), 400, "VALIDATION_ERROR");

    await customerReturn(order.id, req(1));
    const again = await expectHttpError(customerReturn(order.id, req(2)), 400);
    expect(again.errors?.["items.0.quantity"]?.[0]).toMatch(/at most 1/);
    await expect(customerReturn(order.id, req(1))).resolves.toBeTruthy();
    const none = await expectHttpError(customerReturn(order.id, req(1)), 400);
    expect(none.errors?.["items.0.quantity"]?.[0]).toMatch(/already has a return request/);
  });

  it("checks reasons, exchanges and the refund account for COD", async () => {
    const { sellerId } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const items = [{ orderItemId: order.items[0].id, quantity: 1 }];
    await expectHttpError(customerReturn(order.id, { items, reason: "late_delivery", resolution: "refund" }), 400);
    const noAccount = await expectHttpError(customerReturn(order.id, { items, reason: "damaged", resolution: "refund" }), 400);
    expect(noAccount.errors?.refundAccount).toBeTruthy();
    await updateReturnPolicy(sellerId, { allowExchange: false });
    await expectHttpError(customerReturn(order.id, { items, reason: "changed_mind", resolution: "exchange" }), 400);
    await expectHttpError(customerReturn(order.id, { items, reason: "changed_mind", resolution: "replacement" }), 400);
    await expect(customerReturn(order.id, { items, reason: "damaged", resolution: "replacement" })).resolves.toBeTruthy();
  });
});

describe("seller review", () => {
  it("approve a refund with the item coming back → order return started → item received (restock) → refund → completed", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order, products } = await placeOrder(sellerId, { paymentMethod: "jazzcash" });
    const req = await customerReturn(order.id, { items: order.items.map((i) => ({ orderItemId: i.id, quantity: i.quantity })), reason: "not_as_described", resolution: "refund" });
    expect((await listReturns(sellerId, { tab: "needs_review" })).items.map((r) => r.id)).toEqual([req.id]);

    const approved = await approveReturn(sellerId, req.id, { resolution: "refund", requiresReturn: true }, actor);
    expect(approved).toMatchObject({ status: "approved", approvedAmount: 7500, requiresReturn: true });
    expect(approved.instructions).toMatch(/send them back/);
    expect((await Order.findById(order.id).lean())!.status).toBe("return_initiated");
    expect((await listReturns(sellerId, { tab: "awaiting_item" })).total).toBe(1);
    expect(smsOutbox().at(-1)?.text).toMatch(/approved/);

    const before = await stockOf(products[0]);
    const received = await receiveReturn(sellerId, req.id, { action: "restock" }, actor);
    expect(received).toMatchObject({ status: "received", restockAction: "restock" });
    expect(await stockOf(products[0])).toBe(before + 2);
    const o = (await Order.findById(order.id).lean())!;
    expect(o.status).toBe("returned");
    expect(o.items.every((i) => i.returnedQuantity === i.quantity)).toBe(true);
    expect(o.stockReserved).toBe(false);

    expect(received.refunds).toHaveLength(1);
    expect(received.refunds[0]).toMatchObject({ amount: 7500, method: "jazzcash", toOriginalMethod: true, status: "pending" });
    expect((await listReturns(sellerId, {})).counts.refunds).toBe(1);

    await completeRefund(sellerId, received.refunds[0].id, { reference: "JC-998877" }, actor);
    expect((await getReturn(sellerId, req.id)).status).toBe("completed");
    expect((await Order.findById(order.id).lean())!).toMatchObject({ amountRefunded: 7500, paymentStatus: "refunded" });
  });

  it("write-off keeps damaged items out of stock and a partial return leaves the order delivered", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order, products } = await placeOrder(sellerId, { paymentMethod: "easypaisa" });
    const req = await customerReturn(order.id, { items: [{ orderItemId: order.items[0].id, quantity: 1 }], reason: "damaged", resolution: "refund" });
    await approveReturn(sellerId, req.id, { resolution: "refund" }, actor);
    expect((await Order.findById(order.id).lean())!.status).toBe("delivered");
    const before = await stockOf(products[0]);
    const done = await receiveReturn(sellerId, req.id, { action: "write_off", note: "Torn" }, actor);
    expect(done.restockAction).toBe("write_off");
    expect(await stockOf(products[0])).toBe(before);
    expect((await itemsOf(order.id))[0].returnedQuantity).toBe(1);
    expect((await Order.findById(order.id).lean())!.status).toBe("delivered");
    await expectHttpError(receiveReturn(sellerId, req.id, { action: "restock" }, actor), 409, "INVALID_RETURN_STATUS");
  });

  it("partial approval: fewer items and a smaller amount, refund straight away without a return", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const req = await customerReturn(order.id, {
      items: [
        { orderItemId: order.items[0].id, quantity: 2 },
        { orderItemId: order.items[1].id, quantity: 1 },
      ],
      reason: "missing_item",
      resolution: "refund",
      refundAccount: { method: "bank_transfer", accountTitle: "Sana Malik", accountNumber: "PK36 SCBL 0000 0011 2345 6702", bankName: "Meezan" },
    }, []);
    await expectHttpError(approveReturn(sellerId, req.id, { resolution: "refund", items: [{ orderItemId: order.items[0].id, quantity: 3 }] }, actor), 400);
    const approved = await approveReturn(
      sellerId,
      req.id,
      { resolution: "refund", requiresReturn: false, amount: 2500, items: [{ orderItemId: order.items[0].id, quantity: 1 }, { orderItemId: order.items[1].id, quantity: 0 }] },
      actor
    );
    expect(approved).toMatchObject({ status: "partially_approved", approvedAmount: 2500 });
    expect(approved.items.map((i) => i.approvedQuantity)).toEqual([1, 0]);
    expect(approved.refunds[0]).toMatchObject({ amount: 2500, method: "bank_transfer", status: "pending", destination: { accountNumber: "PK36SCBL0000001123456702", bankName: "Meezan" } });
    const stored = (await Refund.findById(approved.refunds[0].id).lean())!;
    expect(isEncrypted(stored.destination!.accountNumber!)).toBe(true);
  });

  it("reject shows the reason; ask for more info waits for the customer's reply", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const token = await tokenOf(order.id);
    const items = [{ orderItemId: order.items[0].id, quantity: 1 }];
    const a = await customerReturn(order.id, { items, reason: "wrong_item", resolution: "replacement" });

    await requestMoreInfo(sellerId, a.id, { question: "Please send a photo of the label" }, actor);
    let detail = await getReturn(sellerId, a.id);
    expect(detail).toMatchObject({ status: "requested", waitingForCustomer: true, infoRequest: { question: "Please send a photo of the label", answer: null } });
    const reply = await replyToRequest(token, a.id, { text: "Here it is" }, [pngFile()], { sessionCookie: signTrackSession(order.id) });
    expect(reply.needsReply).toBe(false);
    detail = await getReturn(sellerId, a.id);
    expect(detail.infoRequest).toMatchObject({ answer: "Here it is" });
    expect(detail.infoRequest!.photos).toHaveLength(1);
    expect(detail.waitingForCustomer).toBe(false);

    const rejected = await rejectReturn(sellerId, a.id, { reason: "The label shows the correct size was sent." }, actor);
    expect(rejected).toMatchObject({ status: "rejected", rejectionReason: "The label shows the correct size was sent." });
    expect(smsOutbox().at(-1)?.text).toMatch(/not accepted/);
    await expectHttpError(approveReturn(sellerId, a.id, { resolution: "reship" }, actor), 409, "INVALID_RETURN_STATUS");
    expect((await listReturns(sellerId, { tab: "completed" })).total).toBe(1);
  });

  it("wrong item → free replacement order at the seller's cost", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order, products } = await placeOrder(sellerId);
    const req = await customerReturn(order.id, { items: [{ orderItemId: order.items[1].id, quantity: 1 }], reason: "wrong_item", resolution: "replacement" });
    const stock = await stockOf(products[1]);
    const approved = await approveReturn(sellerId, req.id, { resolution: "reship", requiresReturn: true }, actor);
    expect(approved.replacementOrder).toMatchObject({ total: 0 });
    expect(approved.priceDifference).toBe(0);
    expect(await stockOf(products[1])).toBe(stock - 1);
    const replacement = (await Order.findById(approved.replacementOrder!.id).lean())!;
    expect(replacement).toMatchObject({ subtotal: 1500, discount: 1500, total: 0, customerId: new Types.ObjectId(approved.customer.id) });
    expect(replacement.items[0]).toMatchObject({ name: "Dupatta", quantity: 1 });
    const done = await receiveReturn(sellerId, req.id, { action: "restock" }, actor);
    expect(done.status).toBe("completed");
  });

  it("exchange: customer pays the difference, or the seller refunds it", async () => {
    const { sellerId, actor } = await setupSeller();
    const pricey = await makeProduct(sellerId, { name: "Silk suit", price: 5000, stockQuantity: 5 });
    const cheap = await makeProduct(sellerId, { name: "Cotton suit", price: 1000, stockQuantity: 5 });

    const up = await placeOrder(sellerId);
    const r1 = await customerReturn(up.order.id, { items: [{ orderItemId: up.order.items[0].id, quantity: 1 }], reason: "changed_mind", resolution: "exchange" });
    expect((await ReturnRequest.findById(r1.id).lean())!.returnShippingPaidBy).toBe("customer");
    const a1 = await approveReturn(sellerId, r1.id, { resolution: "exchange", exchangeItems: [{ productId: pricey._id.toString(), quantity: 1 }] }, actor);
    expect(a1.priceDifference).toBe(2000);
    expect(a1.replacementOrder).toMatchObject({ total: 2000 }); // collected on delivery
    expect(a1.refunds).toHaveLength(0);

    const down = await placeOrder(sellerId);
    const r2 = await customerReturn(down.order.id, { items: [{ orderItemId: down.order.items[0].id, quantity: 1 }], reason: "changed_mind", resolution: "exchange" });
    const a2 = await approveReturn(sellerId, r2.id, { resolution: "exchange", exchangeItems: [{ productId: cheap._id.toString(), quantity: 1 }] }, actor);
    expect(a2.priceDifference).toBe(-2000);
    expect(a2.replacementOrder).toMatchObject({ total: 0 });
    expect(a2.refunds).toHaveLength(1);
    expect(a2.refunds[0]).toMatchObject({ amount: 2000, source: "exchange_difference", status: "pending" });
    await completeRefund(sellerId, a2.refunds[0].id, { reference: "BANK-1" }, actor);
    expect((await getReturn(sellerId, r2.id)).status).toBe("approved"); // still waiting for the item
    expect((await receiveReturn(sellerId, r2.id, { action: "restock" }, actor)).status).toBe("completed");
  });
});

describe("refunds", () => {
  it("can't refund more than paid − refunded − pending; partial then full updates payment status and the ledger", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order } = await placeOrder(sellerId, { paymentMethod: "bank_transfer", upTo: "confirmed" });
    expect(order.total).toBe(7500);

    await expectHttpError(createRefund(sellerId, order.id, { amount: 7501, method: "original", reason: "Too much" }, actor), 422, "REFUND_TOO_LARGE");
    await expectHttpError(createRefund(sellerId, order.id, { amount: 3001, method: "original", reason: "One item", items: [{ orderItemId: order.items[1].id, quantity: 1 }] }, actor), 422, "REFUND_TOO_LARGE");
    await expectHttpError(createRefund(sellerId, order.id, { amount: 100, method: "original", reason: "Test refund", items: [{ orderItemId: order.items[1].id, quantity: 2 }] }, actor), 400);

    const partial = await createRefund(sellerId, order.id, { amount: 3000, method: "original", reason: "Price adjustment" }, actor);
    expect(partial).toMatchObject({ method: "bank_transfer", toOriginalMethod: true, status: "pending" });
    await expectHttpError(createRefund(sellerId, order.id, { amount: 4501, method: "original", reason: "Rest" }, actor), 422, "REFUND_TOO_LARGE");

    await completeRefund(sellerId, partial.id, { reference: "IBFT-123" }, actor);
    let o = (await Order.findById(order.id).lean())!;
    expect(o).toMatchObject({ amountRefunded: 3000, paymentStatus: "partially_refunded" });
    const entries = await LedgerEntry.find({ sellerId, type: "refund" }).lean();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ direction: "debit", amount: 3000, reference: "IBFT-123", status: "settled" });
    expect(smsOutbox().at(-1)?.text).toMatch(/refund of Rs 3,000/);
    await expectHttpError(completeRefund(sellerId, partial.id, { reference: "again" }, actor), 409, "REFUND_NOT_PENDING");

    const rest = await createRefund(sellerId, order.id, { amount: 4500, method: "original", reason: "Rest" }, actor);
    await completeRefund(sellerId, rest.id, { reference: "IBFT-124" }, actor);
    o = (await Order.findById(order.id).lean())!;
    expect(o).toMatchObject({ amountRefunded: 7500, paymentStatus: "refunded" });
    expect(await LedgerEntry.countDocuments({ sellerId, type: "refund" })).toBe(2);
    await expectHttpError(createRefund(sellerId, order.id, { amount: 1, method: "original", reason: "More" }, actor), 409, "NOTHING_TO_REFUND");
  });

  it("COD: nothing to refund before delivery; after delivery manual wallet refunds only; failed refunds free the amount", async () => {
    const { sellerId, actor } = await setupSeller();
    const shipped = await placeOrder(sellerId, { upTo: "shipped" });
    await expectHttpError(createRefund(sellerId, shipped.order.id, { amount: 100, method: "jazzcash", reason: "Test refund" }, actor), 409, "NOTHING_TO_REFUND");

    const { order } = await placeOrder(sellerId);
    await expectHttpError(createRefund(sellerId, order.id, { amount: 100, method: "original", reason: "Test refund" }, actor), 400, "INVALID_REFUND_METHOD");
    const r = await createRefund(sellerId, order.id, { amount: 7500, method: "easypaisa", reason: "All", destination: { accountTitle: "Sana", accountNumber: "03451234567" } }, actor);
    await expectHttpError(createRefund(sellerId, order.id, { amount: 1, method: "easypaisa", reason: "Test refund" }, actor), 409, "NOTHING_TO_REFUND");
    const failed = await failRefund(sellerId, r.id, { reason: "Wrong wallet number" }, actor);
    expect(failed).toMatchObject({ status: "failed", failureReason: "Wrong wallet number" });
    await expect(createRefund(sellerId, order.id, { amount: 7500, method: "easypaisa", reason: "Retry" }, actor)).resolves.toBeTruthy();
    expect(await LedgerEntry.countDocuments({ sellerId, type: "refund" })).toBe(0);
  });

  it("another seller can't touch the refund", async () => {
    const { sellerId, actor } = await setupSeller();
    const other = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const r = await createRefund(sellerId, order.id, { amount: 100, method: "cash", reason: "Test refund" }, actor);
    await expectHttpError(completeRefund(other.sellerId, r.id, { reference: "hack" }, other.actor), 404);
    await expectHttpError(createRefund(other.sellerId, order.id, { amount: 100, method: "cash", reason: "Test refund" }, other.actor), 404);
  });
});

describe("cancellations", () => {
  it("cancel before shipping: prepaid gets an automatic full refund record, COD none", async () => {
    const { sellerId, actor } = await setupSeller();
    const prepaid = await placeOrder(sellerId, { paymentMethod: "jazzcash", upTo: "confirmed" });
    const res = await cancelOrderWithRefund(sellerId, prepaid.order.id, actor, { reason: "Customer changed mind" });
    expect(res.order.status).toBe("cancelled");
    expect(res.refund).toMatchObject({ amount: 7500, method: "jazzcash", toOriginalMethod: true, source: "cancellation", status: "pending" });

    const cod = await placeOrder(sellerId, { upTo: "confirmed" });
    expect((await cancelOrderWithRefund(sellerId, cod.order.id, actor)).refund).toBeNull();
  });

  it("cancel after shipping surfaces the RTO warning", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order } = await placeOrder(sellerId, { paymentMethod: "jazzcash", upTo: "shipped" });
    await expectHttpError(cancelOrderWithRefund(sellerId, order.id, actor), 409, "RTO_WARNING");
    expect(await Refund.countDocuments({ sellerId })).toBe(0);
    const res = await cancelOrderWithRefund(sellerId, order.id, actor, { acceptRto: true });
    expect(res.order.status).toBe("return_initiated");
    expect(res.refund?.amount).toBe(7500);
  });

  it("partial cancellation recalculates totals, releases stock and refunds the prepaid difference", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order, products } = await placeOrder(sellerId, { paymentMethod: "bank_transfer", upTo: "confirmed", shippingFee: 200 });
    expect(order.total).toBe(7700);
    const stock = await stockOf(products[0]);
    const res = await partialCancelOrder(sellerId, order.id, { items: [{ orderItemId: order.items[0].id, quantity: 1 }], reason: "Size not available" }, actor);
    expect(res.order).toMatchObject({ subtotal: 4500, total: 4700 });
    expect(res.order.items[0].quantity).toBe(1);
    expect(res.reducedBy).toBe(3000);
    expect(await stockOf(products[0])).toBe(stock + 1);
    expect(res.refund).toMatchObject({ amount: 3000, source: "partial_cancellation", method: "bank_transfer" });
    expect((await Order.findById(order.id).lean())!.items[0].cancelledQuantity).toBe(1);

    // removing a whole line
    const res2 = await partialCancelOrder(sellerId, order.id, { items: [{ orderItemId: order.items[1].id, quantity: 1 }] }, actor);
    expect(res2.order.items).toHaveLength(1);
    expect(res2.order.total).toBe(3200);
    expect(res2.refund?.amount).toBe(1500);
    await expectHttpError(partialCancelOrder(sellerId, order.id, { items: [{ orderItemId: order.items[0].id, quantity: 1 }] }, actor), 409, "WHOLE_ORDER");
    await expectHttpError(partialCancelOrder(sellerId, order.id, { items: [{ orderItemId: order.items[0].id, quantity: 5 }] }, actor), 400);
  });

  it("partial cancellation is locked after pickup and COD gets no refund", async () => {
    const { sellerId, actor } = await setupSeller();
    const shipped = await placeOrder(sellerId, { upTo: "shipped" });
    await expectHttpError(partialCancelOrder(sellerId, shipped.order.id, { items: [{ orderItemId: shipped.order.items[0].id, quantity: 1 }] }, actor), 409, "ORDER_LOCKED");
    const cod = await placeOrder(sellerId, { upTo: "pending" });
    const res = await partialCancelOrder(sellerId, cod.order.id, { items: [{ orderItemId: cod.order.items[1].id, quantity: 1 }] }, actor);
    expect(res.refund).toBeNull();
    expect(res.order.total).toBe(6000);
  });
});

describe("claims and disputes", () => {
  it("lifecycle open → filed → reimbursed with a claim ledger entry; the disputed flag clears", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order } = await placeOrder(sellerId, { upTo: "shipped" });
    await Order.updateOne({ _id: order.id }, { $set: { courier: "tcs", trackingNumber: "TCS123" } });
    await expectHttpError(createClaim(sellerId, { orderId: order.id, type: "delivered_not_received" }, actor), 409, "INVALID_CLAIM_TYPE");
    const claim = await createClaim(sellerId, { orderId: order.id, type: "lost_in_transit", description: "No scans for 10 days" }, actor);
    expect(claim).toMatchObject({ status: "open", courier: "tcs", trackingNumber: "TCS123", declaredValue: 7500, timeline: "7–15 working days" });
    expect((await Order.findById(order.id).lean())!.disputed).toBe(true);
    await expectHttpError(createClaim(sellerId, { orderId: order.id, type: "lost_in_transit" }, actor), 409, "CLAIM_EXISTS");

    const filed = await fileClaim(sellerId, claim.id, { courierReference: "TCS-CLM-55" }, actor);
    expect(filed.status).toBe("filed");
    expect(new Date(filed.expectedBy!).getTime()).toBeGreaterThan(Date.now() + 14 * 24 * 3600 * 1000);

    await expectHttpError(resolveClaim(sellerId, claim.id, { outcome: "reimbursed", amount: 9000 }, actor), 422, "CLAIM_TOO_LARGE");
    const paid = await resolveClaim(sellerId, claim.id, { outcome: "reimbursed", amount: 7000 }, actor);
    expect(paid).toMatchObject({ status: "reimbursed", reimbursedAmount: 7000 });
    const entry = (await LedgerEntry.findOne({ sellerId, type: "claim" }).lean())!;
    expect(entry).toMatchObject({ direction: "credit", amount: 7000, courier: "tcs", reference: "TCS-CLM-55" });
    expect((await Order.findById(order.id).lean())!.disputed).toBe(false);
    await expectHttpError(resolveClaim(sellerId, claim.id, { outcome: "rejected", reason: "Test refund" }, actor), 409, "INVALID_CLAIM_STATUS");
  });

  it("rejected claims write no ledger entry; claims need a shipped order", async () => {
    const { sellerId, actor } = await setupSeller();
    const pending = await placeOrder(sellerId, { upTo: "confirmed" });
    await expectHttpError(createClaim(sellerId, { orderId: pending.order.id, type: "lost_in_transit" }, actor), 409, "NOT_SHIPPED");
    const { order } = await placeOrder(sellerId);
    const claim = await createClaim(sellerId, { orderId: order.id, type: "damaged_by_courier", declaredValue: 3000 }, actor);
    await expectHttpError(resolveClaim(sellerId, claim.id, { outcome: "rejected" }, actor), 400);
    const rejected = await resolveClaim(sellerId, claim.id, { outcome: "rejected", reason: "Packaging was weak" }, actor);
    expect(rejected.status).toBe("rejected");
    expect(await LedgerEntry.countDocuments({ sellerId, type: "claim" })).toBe(0);
  });

  it("'delivered but not received' becomes a dispute flagged to the seller, escalated to support", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order } = await placeOrder(sellerId);
    const token = await tokenOf(order.id);
    const dispute = await reportNotReceived(token, { description: "Rider never came" }, { sessionCookie: signTrackSession(order.id) });
    expect(dispute).toMatchObject({ isDispute: true, status: "requested" });
    expect((await Order.findById(order.id).lean())!.disputed).toBe(true);
    expect(await Notification.countDocuments({ sellerId, severity: "error" })).toBe(1);
    await expectHttpError(reportNotReceived(token, { description: "Again please" }, { sessionCookie: signTrackSession(order.id) }), 409, "DISPUTE_NOT_ALLOWED");

    const lists = await listReturns(sellerId, { tab: "disputes" });
    expect(lists.items.map((r) => r.id)).toEqual([dispute.id]);
    expect(lists.counts.needs_review).toBe(0);

    const claim = await createClaim(sellerId, { orderId: order.id, type: "delivered_not_received", returnRequestId: dispute.id }, actor);
    expect(claim.returnRequestId).toBe(dispute.id);
    const escalated = await escalateReturn(sellerId, dispute.id, { reason: "Courier has no proof of delivery" }, actor);
    expect(escalated).toMatchObject({ status: "escalated", escalation: { reason: "Seller: Courier has no proof of delivery" } });
    expect((await listReturns(sellerId, { tab: "disputes" })).counts.disputes).toBe(2); // dispute + open claim

    const approved = await approveReturn(sellerId, dispute.id, { resolution: "refund", requiresReturn: true }, actor);
    expect(approved.requiresReturn).toBe(false);
    expect(approved.escalation?.resolvedAt).toBeTruthy();
    expect(approved.refunds[0].amount).toBe(7500);
  });
});

describe("customer risk", () => {
  it("scoring cases: new customer, refuser, serial returner, fake orders", () => {
    const now = new Date();
    const base = { delivered: 0, refused: 0, cancelled: 0, returns: 0, disputes: 0, fake: 0, customerCreatedAt: new Date(now.getTime() - 30 * 86400000), openCodTotal: 3000, codLimit: 50_000, now };
    expect(scoreRisk(base)).toMatchObject({ score: 10, level: "low" });
    expect(scoreRisk({ ...base, refused: 2 })).toMatchObject({ score: 60, level: "high" });
    const serial = scoreRisk({ ...base, delivered: 1, returns: 4 });
    expect(serial.level).toBe("medium");
    expect(serial.reasons.map((r) => r.code)).toEqual(expect.arrayContaining(["returns", "serial_returner", "good_history"]));
    expect(scoreRisk({ ...base, delivered: 10 })).toMatchObject({ score: 0, level: "low" });
    expect(scoreRisk({ ...base, fake: 2 }).score).toBe(90);
    expect(scoreRisk({ ...base, openCodTotal: 40_000 }).reasons.map((r) => r.code)).toContain("high_cod_value");
  });

  it("is recomputed on order events: a new customer is low, a refuser becomes high", async () => {
    const { sellerId, actor } = await setupSeller();
    const phone = uniquePhone();
    const { order } = await placeOrder(sellerId, { upTo: "shipped", phone });
    const risk1 = await getCustomerRisk(sellerId, order.customer.id);
    expect(risk1).toMatchObject({ level: "low" });
    expect(risk1.reasons.map((r) => r.code)).toContain("new_customer");

    await transitionOrder(sellerId, order.id, "return_initiated", actor, { note: "Refused" }); // courier: refused
    const second = await placeOrder(sellerId, { upTo: "shipped", phone });
    await transitionOrder(sellerId, second.order.id, "return_initiated", actor);
    const risk2 = await getCustomerRisk(sellerId, order.customer.id);
    expect(risk2.level).toBe("high");
    expect(risk2.reasons.find((r) => r.code === "refused")).toMatchObject({ label: "Refused 2 parcels at the door", points: 50 });
    const c = (await Customer.findById(order.customer.id).lean())!;
    expect(c.riskFlags).toContain("refused");

    // the order screen shows it
    expect((await getOrderReturns(sellerId, second.order.id)).risk?.level).toBe("high");
  });

  it("serial returner and the return/dispute hooks", async () => {
    const { sellerId } = await setupSeller();
    const phone = uniquePhone();
    let customerId = "";
    for (let i = 0; i < 4; i++) {
      const { order } = await placeOrder(sellerId, { phone });
      customerId = order.customer.id;
      if (i < 3) await customerReturn(order.id, { items: [{ orderItemId: order.items[0].id, quantity: 1 }], reason: "changed_mind", resolution: "exchange" });
    }
    const risk = await getCustomerRisk(sellerId, customerId);
    expect(risk.reasons.map((r) => r.code)).toEqual(expect.arrayContaining(["returns", "serial_returner"]));
    expect(risk.level).toBe("medium");
  });

  it("fake order mark adds risk and can block; the prepaid rule stops COD for risky customers", async () => {
    const { sellerId, actor } = await setupSeller();
    const phone = uniquePhone();
    const { order } = await placeOrder(sellerId, { upTo: "confirmed", phone });
    const risk = await markFakeOrder(sellerId, order.id, { fake: true, reason: "Number switched off" }, actor);
    expect(risk.level).toBe("high");
    expect(risk.fakeOrderIds).toEqual([order.id]);
    expect((await getOrderReturns(sellerId, order.id)).markedFake).toBe(true);

    await updateReturnPolicy(sellerId, { prepaidRiskLevel: "high" });
    const p = await makeProduct(sellerId, { price: 1000 });
    const err = await expectHttpError(createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }], { customer: { name: "Sana", phone } }), actor), 422, "PREPAID_REQUIRED");
    expect(err.errors?.paymentMethod).toBeTruthy();
    await expect(createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }], { customer: { name: "Sana", phone }, paymentMethod: "jazzcash" }), actor)).resolves.toBeTruthy();

    const unmarked = await markFakeOrder(sellerId, order.id, { fake: false }, actor);
    expect(unmarked.fakeOrderIds).toEqual([]);
    const blocked = await markFakeOrder(sellerId, order.id, { fake: true, block: true, reason: "Repeat fake orders" }, actor);
    expect(blocked.isBlocked).toBe(true);
    expect((await Customer.findById(order.customer.id).lean())!.blockedReason).toBe("Repeat fake orders");
  });

  it("recomputeRisk is seller-scoped", async () => {
    const { sellerId } = await setupSeller();
    const other = await setupSeller();
    const { order } = await placeOrder(sellerId);
    await expectHttpError(recomputeRisk(other.sellerId, order.customer.id), 404);
    await expectHttpError(markFakeOrder(other.sellerId, order.id, { fake: true }, other.actor), 404);
  });
});

describe("order panel summary", () => {
  it("lists requests, refunds and claims with the refundable amount and a track link", async () => {
    const { sellerId, actor } = await setupSeller();
    const { order } = await placeOrder(sellerId, { paymentMethod: "jazzcash" });
    await customerReturn(order.id, { items: [{ orderItemId: order.items[0].id, quantity: 1 }], reason: "damaged", resolution: "refund" });
    await createRefund(sellerId, order.id, { amount: 500, method: "original", reason: "Goodwill" }, actor);
    const s = await getOrderReturns(sellerId, order.id);
    expect(s.requests).toHaveLength(1);
    expect(s.refunds).toHaveLength(1);
    expect(s).toMatchObject({ paid: 7500, refundable: 7000, canPartialCancel: false, canReportCourierProblem: true });
    expect(s.trackUrl).toBe(`/track/${await tokenOf(order.id)}`);
    const seller = await User.findById(sellerId).lean();
    expect(seller).toBeTruthy();
    expect(await Claim.countDocuments({ sellerId })).toBe(0);
  });
});
