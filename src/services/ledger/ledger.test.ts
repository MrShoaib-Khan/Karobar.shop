import type { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import type { Courier } from "@/constants/couriers";
import { CodRemittance } from "@/models/CodRemittance";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Order } from "@/models/Order";
import { Shipment } from "@/models/Shipment";
import { createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { createTestSeller } from "@/test/helpers";

import { getCodCollections, getLedgerSummary, listLedger, exportLedgerCsv, parseStatementCsv, previewRemittance, recordRemittance, resolveRemittanceLine, summarize } from ".";

const DAY = 86400_000;
const SYSTEM = { type: "system" as const };

/** A delivered COD parcel: order + shipment + pending cod_expected (what 3A writes). */
async function codParcel(sellerId: Types.ObjectId, tracking: string, amount: number, opts: { courier?: Courier; dueInDays?: number } = {}) {
  const product = await makeProduct(sellerId, { price: amount });
  const order = await createOrder(sellerId, orderInput([{ productId: product._id.toString(), quantity: 1 }]), sellerActor(sellerId));
  const courier = opts.courier ?? "leopards";
  const shipment = await Shipment.create({
    sellerId,
    orderId: order.id,
    courier,
    trackingNumber: tracking,
    status: "delivered",
    destination: { line1: "House 1", city: "Lahore" },
    declaredWeightGrams: 500,
    codAmount: amount,
    codRemittance: { status: "pending" },
  });
  await Order.updateOne({ _id: order.id }, { trackingNumber: tracking, courier, status: "delivered" });
  const entry = await LedgerEntry.create({
    sellerId,
    type: "cod_expected",
    direction: "credit",
    amount,
    status: "pending",
    orderId: order.id,
    shipmentId: shipment._id,
    courier,
    occurredAt: new Date(Date.now() - 12 * DAY),
    dueAt: new Date(Date.now() + (opts.dueInDays ?? -2) * DAY),
    createdBy: SYSTEM,
  });
  return { order, shipment, entry };
}

const today = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);

describe("statement CSV", () => {
  it("finds tracking + amount columns and reads Rs amounts", () => {
    const { rows, errors } = parseStatementCsv("﻿CN Number,Consignee,COD Amount\nlp-100 1,Sana,\"Rs. 2,450.00\"\nLP1002,Ali,1800\n,,\nLP1003,Zara,abc\n");
    expect(rows).toEqual([
      { trackingNumber: "LP-1001", amount: 2450 },
      { trackingNumber: "LP1002", amount: 1800 },
    ]);
    expect(errors).toEqual([{ row: 5, message: '"abc" isn\'t an amount' }]);
    expect(parseStatementCsv("foo,bar\n1,2").errors[0].message).toMatch(/tracking number and amount/);
  });
});

describe("COD remittance matching", () => {
  it("statement import: exact, short, extra and missing lines; settles and applies to orders", async () => {
    const { user } = await createTestSeller();
    const sellerId = user._id;
    const actor = sellerActor(sellerId);
    const exact = await codParcel(sellerId, "LP1001", 2500);
    const short = await codParcel(sellerId, "LP1002", 3000);
    const missing = await codParcel(sellerId, "LP1003", 1500);
    const notDueYet = await codParcel(sellerId, "LP1004", 1200, { dueInDays: 5 });
    await codParcel(sellerId, "TCS9", 999, { courier: "tcs" }); // other courier: ignored

    const csv = "Tracking number,Amount\nLP1001,2500\nlp1002,2800\nLP7777,600\n";
    const preview = await previewRemittance(sellerId, { courier: "leopards", remittedAt: today(), csv, amount: 6000 });
    expect(preview.lines.map((l) => [l.trackingNumber, l.result, l.expected, l.received])).toEqual([
      ["LP1001", "matched", 2500, 2500],
      ["LP1002", "short", 3000, 2800],
      ["LP7777", "extra", 0, 600],
      ["LP1003", "missing", 1500, 0],
    ]);
    expect(preview.totals).toMatchObject({ received: 5900, matched: 1, short: 1, extra: 1, missing: 1 });
    expect(preview.totalDifference).toBe(100);
    expect(await LedgerEntry.countDocuments({ sellerId, type: "cod_received" })).toBe(0); // dry run

    const rem = await recordRemittance(sellerId, { courier: "leopards", remittedAt: today(), csv, reference: "LCS-REM-55" }, actor);
    expect(rem).toMatchObject({ amount: 5900, openIssues: 3, source: "csv" });

    expect(await LedgerEntry.findById(exact.entry._id).lean()).toMatchObject({ status: "settled", settledAmount: 2500 });
    expect(await LedgerEntry.findById(short.entry._id).lean()).toMatchObject({ status: "pending", settledAmount: 2800 });
    expect(await LedgerEntry.findById(missing.entry._id).lean()).toMatchObject({ status: "pending", settledAmount: 0 });
    expect(await LedgerEntry.findById(notDueYet.entry._id).lean()).toMatchObject({ status: "pending", settledAmount: 0 });
    const received = await LedgerEntry.find({ sellerId, type: "cod_received" }).sort({ amount: -1 }).lean();
    expect(received.map((r) => r.amount)).toEqual([2800, 2500, 600]);
    expect((await Shipment.findById(exact.shipment._id).lean())!.codRemittance).toMatchObject({ status: "remitted", amount: 2500, reference: "LCS-REM-55" });
    expect(await Order.findById(exact.order.id).lean()).toMatchObject({ paymentStatus: "paid", amountPaid: 2500 });
    expect(await Order.findById(short.order.id).lean()).toMatchObject({ paymentStatus: "partially_paid", amountPaid: 2800 });

    // Outstanding: 200 short + 1500 missing + 1200 not due + TCS 999.
    const cod = await getCodCollections(sellerId);
    expect(cod.totals).toMatchObject({ parcels: 4, outstanding: 3899, overdueParcels: 3, overdueAmount: 2699 });
    expect(cod.couriers.find((c) => c.courier === "leopards")).toMatchObject({ parcels: 3, outstanding: 2900, overdueAmount: 1700 });
    expect(cod.openIssues).toBe(1);

    // Follow-up: write off the short Rs 200.
    const shortLine = rem.lines.find((l) => l.result === "short")!;
    const after = await resolveRemittanceLine(sellerId, rem.id, { lineId: shortLine.id, resolution: "Courier deducted damage fee", writeOff: true }, actor);
    expect(after.openIssues).toBe(2);
    expect(await LedgerEntry.findById(short.entry._id).lean()).toMatchObject({ status: "settled" });
    await expect(resolveRemittanceLine(sellerId, rem.id, { lineId: shortLine.id, resolution: "again" }, actor)).rejects.toMatchObject({ status: 409 });
    const other = await createTestSeller();
    await expect(resolveRemittanceLine(other.user._id, rem.id, { lineId: shortLine.id, resolution: "x" }, actor)).rejects.toMatchObject({ status: 404 });
  });

  it("hand-picked parcels: exact and over-paid, and refuses paid / foreign / other-courier parcels", async () => {
    const { user } = await createTestSeller();
    const sellerId = user._id;
    const a = await codParcel(sellerId, "PX1", 1000, { courier: "postex" });
    const b = await codParcel(sellerId, "PX2", 2000, { courier: "postex" });
    const rem = await recordRemittance(
      sellerId,
      { courier: "postex", remittedAt: today(), lines: [{ ledgerEntryId: a.entry._id.toString(), amount: 1000 }, { ledgerEntryId: b.entry._id.toString(), amount: 2100 }] },
      sellerActor(sellerId)
    );
    expect(rem.lines.map((l) => l.result)).toEqual(["matched", "over"]);
    expect(rem.openIssues).toBe(1);
    expect(await LedgerEntry.findById(b.entry._id).lean()).toMatchObject({ status: "settled", settledAmount: 2000 });
    expect(await Order.findById(b.order.id).lean()).toMatchObject({ amountPaid: 2000, paymentStatus: "paid" });

    await expect(recordRemittance(sellerId, { courier: "postex", remittedAt: today(), lines: [{ ledgerEntryId: a.entry._id.toString(), amount: 1000 }] }, sellerActor(sellerId))).rejects.toMatchObject({ status: 400, code: "UNKNOWN_PARCEL" });
    const c = await codParcel(sellerId, "TC1", 500, { courier: "tcs" });
    await expect(recordRemittance(sellerId, { courier: "postex", remittedAt: today(), lines: [{ ledgerEntryId: c.entry._id.toString(), amount: 500 }] }, sellerActor(sellerId))).rejects.toMatchObject({ code: "WRONG_COURIER" });
    const intruder = await createTestSeller();
    await expect(recordRemittance(intruder.user._id, { courier: "tcs", remittedAt: today(), lines: [{ ledgerEntryId: c.entry._id.toString(), amount: 500 }] }, sellerActor(intruder.user._id))).rejects.toMatchObject({ code: "UNKNOWN_PARCEL" });
    expect(await CodRemittance.countDocuments({ sellerId: intruder.user._id })).toBe(0);
  });
});

describe("summary: expected vs received → net payable", () => {
  const at = new Date("2026-12-05T10:00:00Z");
  const row = (type: string, direction: "credit" | "debit", amount: number, status = "settled", extra: Record<string, unknown> = {}) =>
    ({ type, direction, amount, status, settledAmount: 0, occurredAt: at, dueAt: null, courier: null, ...extra }) as Parameters<typeof summarize>[0][number];

  it("handles every entry type", () => {
    const now = new Date("2026-12-20T00:00:00Z");
    const s = summarize(
      [
        row("cod_expected", "credit", 5000, "pending", { settledAmount: 1000, dueAt: new Date("2026-12-10") }), // 4000 outstanding, overdue
        row("cod_expected", "credit", 2000, "pending", { dueAt: new Date("2026-12-25") }), // 2000 outstanding, not overdue
        row("cod_expected", "credit", 3000, "settled", { settledAmount: 3000 }),
        row("cod_expected", "credit", 999, "cancelled"),
        row("cod_received", "credit", 4000),
        row("prepaid_received", "credit", 6000),
        row("refund", "debit", 1500),
        row("shipping_charge", "debit", 800),
        row("return_charge", "debit", 300),
        row("weight_adjustment", "debit", 120),
        row("weight_adjustment", "credit", 20),
        row("platform_fee", "debit", 250),
        row("claim", "credit", 700),
        row("claim", "credit", 400, "pending"), // not received yet
        row("adjustment", "credit", 100),
        row("adjustment", "debit", 30),
        row("payout", "debit", 5000),
      ],
      "2026-12-01",
      "2026-12-31",
      now
    );
    expect(s).toMatchObject({
      codExpected: 10000,
      codReceived: 4000,
      codOutstanding: 6000,
      codOverdue: 4000,
      prepaidReceived: 6000,
      refunds: 1500,
      shippingCharges: 800,
      returnCharges: 300,
      weightAdjustments: 100,
      platformFees: 250,
      claims: 700,
      adjustments: 70,
      totalIn: 4000 + 6000 + 20 + 700 + 100,
      totalOut: 1500 + 800 + 300 + 120 + 250 + 30,
      payouts: 5000,
    });
    expect(s.netPayable).toBe(10820 - 3000);
    expect(s.balance).toBe(7820 - 5000);
  });

  it("reads the seller's own entries in the date range, lists and exports them", async () => {
    const { user } = await createTestSeller();
    const other = await createTestSeller();
    const base = { createdBy: SYSTEM, occurredAt: new Date("2026-11-15T10:00:00Z") };
    await LedgerEntry.create([
      { ...base, sellerId: user._id, type: "prepaid_received", direction: "credit", amount: 4000, reference: "IBFT-1" },
      { ...base, sellerId: user._id, type: "refund", direction: "debit", amount: 1000 },
      { ...base, sellerId: user._id, type: "shipping_charge", direction: "debit", amount: 250, occurredAt: new Date("2026-10-01") },
      { ...base, sellerId: other.user._id, type: "prepaid_received", direction: "credit", amount: 99999 },
    ]);
    const s = await getLedgerSummary(user._id, { from: "2026-11-01", to: "2026-11-30" });
    expect(s).toMatchObject({ prepaidReceived: 4000, refunds: 1000, shippingCharges: 0, netPayable: 3000 });

    const list = await listLedger(user._id, { type: "refund" });
    expect(list.items).toHaveLength(1);
    expect((await listLedger(user._id, { search: "IBFT" })).items).toHaveLength(1);
    expect((await listLedger(user._id, {})).total).toBe(3);
    const csv = await exportLedgerCsv(user._id, { from: "2026-11-01", to: "2026-11-30" });
    expect(csv.split("\r\n").filter(Boolean)).toHaveLength(3);
    expect(csv).toContain("Refund");
    expect(csv).not.toContain("99999");
  });
});
