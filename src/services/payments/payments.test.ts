import { describe, expect, it } from "vitest";

import { mockSignature } from "@/lib/payments";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { createTestSeller } from "@/test/helpers";
import { createOrderSchema } from "@/validators/orders";
import { isValidPkIban, markPaidSchema, normalizeWalletNumber, paymentSettingsSchema } from "@/validators/payments";

import { runInTransaction } from "../inventory/transaction";
import { customerMethods, DEFAULT_PAYMENT_SETTINGS } from "./settings";

import {
  MAX_PENDING_PROOFS,
  approvePayment,
  getOrderPayments,
  getPayPage,
  handleGatewayCallback,
  markOrderPaid,
  recordPayment,
  rejectPayment,
  startCheckout,
  submitProof,
  updatePaymentSettings,
} from ".";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const png = () => new File([PNG], "proof.png", { type: "image/png" });

const VALID_IBAN = "PK36SCBL0000001123456702";

const BASE_SETTINGS = {
  cod: { enabled: true },
  jazzcash: { enabled: true, accountTitle: "Ayesha Khan", accountNumber: "0300 1234567", useGateway: true },
  easypaisa: { enabled: false, accountTitle: null, accountNumber: null, useGateway: false },
  bankTransfer: { enabled: true, bankName: "Meezan Bank", accountTitle: "Ayesha's Boutique", iban: "pk36 scbl 0000 0011 2345 6702", accountNumber: null },
  card: { enabled: false },
  instructions: null,
};

async function setup(opts: { price?: number; paymentMethod?: "cod" | "bank_transfer" } = {}) {
  const seller = await createTestSeller();
  const sellerId = seller.user._id;
  await updatePaymentSettings(sellerId, BASE_SETTINGS);
  const product = await makeProduct(sellerId, { price: opts.price ?? 3000 });
  const order = await createOrder(sellerId, orderInput([{ productId: product._id.toString(), quantity: 1 }], { paymentMethod: opts.paymentMethod ?? "bank_transfer" }), sellerActor(sellerId));
  const token = (await Order.findById(order.id).lean())!.publicToken;
  return { seller, sellerId, order, token, actor: sellerActor(sellerId) };
}

let ipSeq = 0;
const ip = () => `10.1.0.${++ipSeq}`;

describe("payment settings validation", () => {
  it("checks PK IBANs (format + mod-97) and wallet numbers", () => {
    expect(isValidPkIban(VALID_IBAN)).toBe(true);
    expect(isValidPkIban("pk36 scbl 0000 0011 2345 6702")).toBe(true);
    expect(isValidPkIban("PK37SCBL0000001123456702")).toBe(false); // checksum
    expect(isValidPkIban("GB82WEST12345698765432")).toBe(false);
    expect(isValidPkIban("PK36SCBL00000011234567")).toBe(false); // length
    expect(normalizeWalletNumber("0300-1234567")).toBe("+923001234567");
    expect(normalizeWalletNumber("042 35761234")).toBeNull(); // landline
  });

  it("requires account details for enabled manual methods and normalizes them", () => {
    const bad = paymentSettingsSchema.safeParse({
      ...BASE_SETTINGS,
      jazzcash: { enabled: true, accountTitle: "", accountNumber: "12345", useGateway: false },
      bankTransfer: { enabled: true, bankName: "", accountTitle: "X", iban: "PK00XXXX", accountNumber: null },
    });
    expect(bad.success).toBe(false);
    const paths = bad.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["jazzcash.accountNumber", "jazzcash.accountTitle", "bankTransfer.iban", "bankTransfer.bankName"]));

    const none = paymentSettingsSchema.safeParse({ ...BASE_SETTINGS, cod: { enabled: false }, jazzcash: { ...BASE_SETTINGS.jazzcash, enabled: false }, bankTransfer: { ...BASE_SETTINGS.bankTransfer, enabled: false } });
    expect(none.success).toBe(false);

    const good = paymentSettingsSchema.parse(BASE_SETTINGS);
    expect(good.jazzcash.accountNumber).toBe("+923001234567");
    expect(good.bankTransfer.iban).toBe(VALID_IBAN);
  });

  it("defaults to COD only and never enables cards without Stripe keys", async () => {
    const seller = await createTestSeller();
    const saved = await updatePaymentSettings(seller.user._id, { ...BASE_SETTINGS, card: { enabled: true } });
    expect(saved.card.enabled).toBe(false);
    expect(saved.gateways).toEqual({ jazzcash: "test", easypaisa: "off", card: false });
  });

  it("keeps EasyPaisa hidden: it can't be switched on or offered to customers", async () => {
    const seller = await createTestSeller();
    const easypaisa = { enabled: true, accountTitle: "Sana Malik", accountNumber: "0345 1234567", useGateway: true };
    const saved = await updatePaymentSettings(seller.user._id, { ...BASE_SETTINGS, easypaisa });
    expect(saved.easypaisa).toMatchObject({ enabled: false, useGateway: false, accountNumber: "+923451234567" });
    expect(customerMethods({ ...DEFAULT_PAYMENT_SETTINGS, easypaisa: { ...easypaisa, accountNumber: "+923451234567" } }).map((m) => m.method)).not.toContain("easypaisa");
    expect(markPaidSchema.safeParse({ amount: 100, method: "easypaisa" }).success).toBe(false);
    expect(createOrderSchema.shape.paymentMethod.safeParse("easypaisa").success).toBe(false);
    expect(createOrderSchema.shape.paymentMethod.safeParse("jazzcash").success).toBe(true);
  });
});

describe("recordPayment", () => {
  it("moves unpaid → partially_paid → paid and writes prepaid_received", async () => {
    const { sellerId, order, actor } = await setup();
    const first = await recordPayment(sellerId, order.id, { amount: 1000, method: "bank_transfer", reference: "TXN1" }, actor);
    expect(first).toMatchObject({ paymentStatus: "partially_paid", amountPaid: 1000, due: 2000, overpaidBy: 0 });
    const second = await recordPayment(sellerId, order.id, { amount: 2000, method: "jazzcash" }, actor);
    expect(second).toMatchObject({ paymentStatus: "paid", amountPaid: 3000, due: 0 });

    const ledger = await LedgerEntry.find({ sellerId, orderId: order.id }).sort({ createdAt: 1 }).lean();
    expect(ledger.map((l) => [l.type, l.direction, l.amount, l.status])).toEqual([
      ["prepaid_received", "credit", 1000, "settled"],
      ["prepaid_received", "credit", 2000, "settled"],
    ]);
    const o = await Order.findById(order.id).lean();
    expect(o!.auditLog.filter((a) => a.action === "payment.received")).toHaveLength(2);
    expect(await Payment.countDocuments({ orderId: order.id, status: "verified" })).toBe(2);
  });

  it("is atomic: joins the caller's transaction and rolls back with it", async () => {
    const { sellerId, order, actor } = await setup();
    await expect(
      runInTransaction(async (session) => {
        await recordPayment(sellerId, order.id, { amount: 3000, method: "bank_transfer" }, actor, { session });
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
    expect((await Order.findById(order.id).lean())!.amountPaid).toBe(0);
    expect(await LedgerEntry.countDocuments({ orderId: order.id })).toBe(0);
    expect(await Payment.countDocuments({ orderId: order.id })).toBe(0);
  });

  it("loses no money under concurrent payments", async () => {
    const { sellerId, order, actor } = await setup();
    await Promise.all([1, 2, 3].map(() => recordPayment(sellerId, order.id, { amount: 500, method: "easypaisa" }, actor)));
    const o = await Order.findById(order.id).lean();
    expect(o).toMatchObject({ amountPaid: 1500, paymentStatus: "partially_paid" });
    expect(await LedgerEntry.countDocuments({ orderId: order.id, type: "prepaid_received" })).toBe(3);
  });

  it("rejects bad amounts and other sellers' orders", async () => {
    const { order, actor } = await setup();
    const other = await createTestSeller();
    await expect(recordPayment(other.user._id, order.id, { amount: 100, method: "bank_transfer" }, actor)).rejects.toMatchObject({ status: 404 });
    await expect(recordPayment(order.id, order.id, { amount: 1.5, method: "bank_transfer" }, actor)).rejects.toMatchObject({ status: 400 });
  });

  it("cash 'Mark as paid' on a COD order writes cod_received and settles its pending cod_expected", async () => {
    const { sellerId, order, actor } = await setup({ paymentMethod: "cod" });
    await LedgerEntry.create({ sellerId, type: "cod_expected", direction: "credit", amount: 3000, status: "pending", orderId: order.id, courier: "postex", createdBy: { type: "system" } });
    const res = await markOrderPaid(sellerId, order.id, { amount: 3000, method: "cash", reference: "Self delivery" }, actor);
    expect(res.paymentStatus).toBe("paid");
    const entries = await LedgerEntry.find({ orderId: order.id }).lean();
    expect(entries.find((e) => e.type === "cod_received")).toMatchObject({ amount: 3000, status: "settled" });
    expect(entries.find((e) => e.type === "cod_expected")).toMatchObject({ status: "settled", settledAmount: 3000 });
  });
});

describe("proof upload and review", () => {
  it("shows public pay data by token only, without internal fields", async () => {
    const { token, order } = await setup();
    const page = await getPayPage(token);
    expect(page).toMatchObject({ state: "payable", order: { number: order.orderNumber, total: 3000, amountDue: 3000, customerFirstName: "Sana" }, canUpload: true });
    expect(page.methods.map((m) => `${m.method}:${m.kind}`)).toEqual(["jazzcash:online", "jazzcash:manual", "bank_transfer:manual"]);
    expect(page.methods.find((m) => m.method === "bank_transfer")).toMatchObject({ iban: VALID_IBAN, bankName: "Meezan Bank" });
    const json = JSON.stringify(page);
    for (const leak of ["_id", "sellerId", "orderId", "customerId", "publicToken", "+92300111", "Gulberg", order.id]) expect(json).not.toContain(leak);
    await expect(getPayPage("x".repeat(32))).rejects.toMatchObject({ status: 404 });
    await expect(getPayPage("../etc")).rejects.toMatchObject({ status: 404 });
  });

  it("accepts a screenshot → submitted proof, notifies the seller, and validates input", async () => {
    const { sellerId, token, order } = await setup();
    const page = await submitProof(token, { method: "bank_transfer", amount: "3000", reference: "IBFT-998" }, png(), { ip: ip() });
    expect(page.proofs).toEqual([expect.objectContaining({ amount: 3000, status: "checking", method: "bank_transfer" })]);
    const p = await Payment.findOne({ orderId: order.id }).lean();
    expect(p).toMatchObject({ status: "submitted", claimedAmount: 3000, expectedAmount: 3000, provider: "manual", proof: { reference: "IBFT-998" } });
    expect(await Notification.countDocuments({ sellerId, type: "payment_proof" })).toBe(1);

    // EasyPaisa is hidden for now, so it is refused before the shop's settings are even read.
    await expect(submitProof(token, { method: "easypaisa", amount: "3000" }, png(), { ip: ip() })).rejects.toMatchObject({ name: "ZodError" });
    await expect(submitProof(token, { method: "bank_transfer", amount: "0" }, png(), { ip: ip() })).rejects.toMatchObject({ name: "ZodError" });
    await expect(submitProof(token, { method: "bank_transfer", amount: "100" }, new File([Buffer.from("not an image")], "a.png", { type: "image/png" }), { ip: ip() })).rejects.toMatchObject({ status: 400 });
    const big = new File([Buffer.alloc(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    await expect(submitProof(token, { method: "bank_transfer", amount: "100" }, big, { ip: ip() })).rejects.toMatchObject({ status: 400, code: "IMAGE_TOO_LARGE" });
  });

  it("caps waiting proofs and rate-limits per order and per IP", async () => {
    const { token } = await setup();
    for (let i = 0; i < MAX_PENDING_PROOFS; i++) await submitProof(token, { method: "bank_transfer", amount: "100" }, png(), { ip: ip() });
    expect((await getPayPage(token)).canUpload).toBe(false);
    await expect(submitProof(token, { method: "bank_transfer", amount: "100" }, png(), { ip: ip() })).rejects.toMatchObject({ status: 409, code: "TOO_MANY_PENDING" });
    await expect(submitProof(token, { method: "bank_transfer", amount: "100" }, png(), { ip: ip() })).rejects.toMatchObject({ status: 409 });
    // 5 attempts per order per hour (all used above) — the 6th is refused before anything else.
    await expect(submitProof(token, { method: "bank_transfer", amount: "100" }, png(), { ip: ip() })).rejects.toMatchObject({ status: 429 });

    const sameIp = ip();
    const tokens = await Promise.all([1, 2, 3].map(async () => (await setup()).token));
    let refused = 0;
    for (let i = 0; i < 11; i++) {
      try {
        await submitProof(tokens[i % 3], { method: "bank_transfer", amount: "x" }, png(), { ip: sameIp });
      } catch (e) {
        if ((e as { status?: number }).status === 429) refused++;
      }
    }
    expect(refused).toBe(1);
  });

  it("approves full, partial (with request-remaining message) and overpaid amounts; rejects with a reason", async () => {
    const { sellerId, token, order, actor } = await setup();
    await submitProof(token, { method: "bank_transfer", amount: "2000" }, png(), { ip: ip() });
    const partial = await Payment.findOne({ orderId: order.id, status: "submitted" }).lean();
    const r1 = await approvePayment(sellerId, partial!._id.toString(), {}, actor);
    expect(r1).toMatchObject({ paymentStatus: "partially_paid", amountPaid: 2000, due: 1000 });
    const view = await getOrderPayments(sellerId, order.id, "https://shop.test");
    expect(view.messages.requestRemaining).toContain("Rs 1,000 is still remaining");
    expect(view.payUrl).toBe(`https://shop.test/pay/${token}`);
    await expect(approvePayment(sellerId, partial!._id.toString(), {}, actor)).rejects.toMatchObject({ status: 409, code: "ALREADY_REVIEWED" });

    await submitProof(token, { method: "bank_transfer", amount: "500" }, png(), { ip: ip() });
    const wrong = await Payment.findOne({ orderId: order.id, status: "submitted" }).lean();
    const rejected = await rejectPayment(sellerId, wrong!._id.toString(), "No money received in our account", actor);
    expect(rejected).toMatchObject({ status: "rejected", rejectionReason: "No money received in our account" });
    expect((await getPayPage(token)).proofs[0]).toMatchObject({ status: "rejected", rejectionReason: "No money received in our account" });
    expect((await Order.findById(order.id).lean())!.amountPaid).toBe(2000);

    await submitProof(token, { method: "bank_transfer", amount: "1000" }, png(), { ip: ip() });
    const last = await Payment.findOne({ orderId: order.id, status: "submitted" }).lean();
    // The seller saw Rs 1,500 arrive, not the Rs 1,000 entered → overpaid by 500.
    const r3 = await approvePayment(sellerId, last!._id.toString(), { amount: 1500 }, actor);
    expect(r3).toMatchObject({ paymentStatus: "paid", amountPaid: 3500, due: 0, overpaidBy: 500 });
    expect(r3.payment).toMatchObject({ amount: 1500, claimedAmount: 1000, status: "verified" });
    expect((await getPayPage(token)).state).toBe("paid");
    expect(await LedgerEntry.countDocuments({ orderId: order.id, type: "prepaid_received" })).toBe(2);
  });

  it("refuses proofs on cancelled, paid and expired orders", async () => {
    const a = await setup();
    await Order.updateOne({ _id: a.order.id }, { status: "cancelled" });
    expect((await getPayPage(a.token)).state).toBe("cancelled");
    expect((await getPayPage(a.token)).methods).toEqual([]);
    await expect(submitProof(a.token, { method: "bank_transfer", amount: "100" }, png(), { ip: ip() })).rejects.toMatchObject({ status: 409, code: "ORDER_CANCELLED" });

    const b = await setup();
    await Order.updateOne({ _id: b.order.id }, { createdAt: new Date(Date.now() - 31 * 86400_000) }, { timestamps: false, strict: false });
    expect((await getPayPage(b.token)).state).toBe("expired");
  });
});

describe("online checkout (mock gateway)", () => {
  it("success: callback verifies the payment once, updates the order and ledger", async () => {
    const { sellerId, token, order } = await setup();
    const res = await startCheckout(token, "jazzcash", { ip: ip(), baseUrl: "https://shop.test" });
    const url = new URL(res.redirectUrl!);
    expect(url.pathname).toBe(`/pay/${token}/mock`);
    const ref = url.searchParams.get("ref")!;
    const body = JSON.stringify({ ref, outcome: "paid", sig: url.searchParams.get("sig"), amount: 3000 });

    await expect(handleGatewayCallback("mock", { body: JSON.stringify({ ref, outcome: "paid", sig: mockSignature("forged") }), headers: new Headers() })).rejects.toMatchObject({ status: 400, code: "INVALID_SIGNATURE" });
    expect((await Order.findById(order.id).lean())!.amountPaid).toBe(0);

    expect(await handleGatewayCallback("mock", { body, headers: new Headers() })).toEqual({ status: "paid", payPath: `/pay/${token}` });
    expect(await handleGatewayCallback("mock", { body, headers: new Headers() })).toMatchObject({ status: "duplicate" });
    const o = await Order.findById(order.id).lean();
    expect(o).toMatchObject({ amountPaid: 3000, paymentStatus: "paid" });
    expect(await LedgerEntry.countDocuments({ sellerId, orderId: order.id, type: "prepaid_received" })).toBe(1);
    expect(await Payment.findOne({ providerRef: ref }).lean()).toMatchObject({ status: "verified", provider: "mock", method: "jazzcash" });
    expect(await Notification.countDocuments({ sellerId, type: "payment_received" })).toBe(1);
  });

  it("failure: marks the attempt failed and leaves the order unpaid; disabled methods are refused", async () => {
    const { token, order } = await setup();
    const res = await startCheckout(token, "jazzcash", { ip: ip(), baseUrl: "https://shop.test" });
    const url = new URL(res.redirectUrl!);
    const ref = url.searchParams.get("ref")!;
    const out = await handleGatewayCallback("mock", { body: JSON.stringify({ ref, outcome: "failed", sig: url.searchParams.get("sig") }), headers: new Headers() });
    expect(out.status).toBe("failed");
    expect(await Payment.findOne({ providerRef: ref }).lean()).toMatchObject({ status: "failed" });
    expect((await Order.findById(order.id).lean())!.paymentStatus).toBe("unpaid");

    await expect(startCheckout(token, "easypaisa", { ip: ip(), baseUrl: "https://shop.test" })).rejects.toMatchObject({ status: 400, code: "METHOD_NOT_ACCEPTED" });
    await expect(startCheckout(token, "stripe", { ip: ip(), baseUrl: "https://shop.test" })).rejects.toMatchObject({ status: 400 });
  });
});
