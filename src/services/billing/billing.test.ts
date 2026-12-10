import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { calculateBill, type SellerMonthData } from "./engine";
import { EXAMPLE_MONTH, estimateMonth } from "./estimate";
import { periodFromKey, periodKeyOf, previousPeriodKey, sameDayIn, shiftPeriodKey } from "./period";
import { planAt, type PlanVersion } from "./plans";

const seller = new Types.ObjectId();
const NOV = periodFromKey("2026-11");
/** A Pakistan-time moment: pk("2026-11-03 10:00"). */
const pk = (s: string) => new Date(`${s.replace(" ", "T")}:00+05:00`);

function plan(over: Partial<PlanVersion> = {}): PlanVersion {
  return {
    _id: new Types.ObjectId(),
    sellerId: seller,
    planType: "custom",
    commissionPercent: 2,
    monthlyFee: 3000,
    aiFeePerOrder: 10,
    shippingMarkupPercent: 10,
    freeOrdersPerMonth: 0,
    isActive: true,
    validFrom: pk("2026-01-01 00:00"),
    validUntil: null,
    version: 1,
    cancelledAt: null,
    createdAt: new Date(),
    ...over,
  } as PlanVersion;
}

const data = (over: Partial<SellerMonthData> = {}): SellerMonthData => ({ plans: [plan()], delivered: [], ai: [], shipments: [], charges: [], ...over });
const delivered = (total: number, at: string, amountRefunded = 0) => ({ sellerId: seller, total, amountRefunded, deliveredAt: pk(at) });

describe("billing periods (Asia/Karachi)", () => {
  it("month boundaries are Pakistan midnight", () => {
    expect(NOV.start.toISOString()).toBe("2026-10-31T19:00:00.000Z");
    expect(NOV.end.toISOString()).toBe("2026-11-30T19:00:00.000Z");
    expect(periodKeyOf(new Date("2026-11-30T18:59:59.999Z"))).toBe("2026-11");
    expect(periodKeyOf(new Date("2026-11-30T19:00:00.000Z"))).toBe("2026-12");
    expect(previousPeriodKey(new Date("2027-01-01T00:30:00+05:00"))).toBe("2026-12");
    expect(shiftPeriodKey("2026-12", 1)).toBe("2027-01");
    expect(periodKeyOf(sameDayIn("2027-02", 31))).toBe("2027-02");
  });
});

describe("calculateBill", () => {
  it("commission on delivered value after refunds, minus the month's first free orders", () => {
    const bill = calculateBill(
      NOV,
      data({
        plans: [plan({ freeOrdersPerMonth: 2, monthlyFee: 0, aiFeePerOrder: 0 })],
        delivered: [delivered(5000, "2026-11-20 10:00"), delivered(1000, "2026-11-01 09:00"), delivered(2000, "2026-11-02 09:00"), delivered(3000, "2026-11-10 09:00", 500)],
      })
    );
    // first two by delivery time (1000, 2000) are free; base = 2500 + 5000
    expect(bill.usage).toMatchObject({ deliveredOrders: 4, freeOrders: 2, commissionBase: 7500, deliveredValue: 10500 });
    expect(bill.lines).toEqual([expect.objectContaining({ type: "commission", amount: 150 })]);
    expect(bill.lines[0].description).toContain("first 2 free");
    expect(bill.total).toBe(150);
  });

  it("rounds commission once per rate (integer rupees)", () => {
    const bill = calculateBill(NOV, data({ plans: [plan({ commissionPercent: 2.5, monthlyFee: 0 })], delivered: [delivered(999, "2026-11-05 10:00"), delivered(999, "2026-11-06 10:00")] }));
    expect(bill.revenue.commission).toBe(Math.round(1998 * 0.025)); // 50, not 25+25
  });

  it("monthly fee, AI fee per AI order, manual charges; shipping margin is revenue but not on the invoice", () => {
    const chargeId = new Types.ObjectId();
    const bill = calculateBill(
      NOV,
      data({
        ai: [{ sellerId: seller, createdAt: pk("2026-11-03 10:00") }, { sellerId: seller, createdAt: pk("2026-11-04 10:00") }],
        shipments: [{ sellerId: seller, margin: 25, bookedAt: pk("2026-11-03 10:00") }, { sellerId: seller, margin: 40, bookedAt: pk("2026-11-05 10:00") }],
        charges: [{ _id: chargeId, sellerId: seller, amount: 1500, description: "Product photos", dueDate: pk("2026-11-20 23:59"), createdAt: pk("2026-11-01 10:00"), frequency: "one_off", periodKey: null }],
      })
    );
    expect(bill.lines.map((l) => [l.type, l.amount])).toEqual([
      ["monthly_fee", 3000],
      ["ai_fee", 20],
      ["charge", 1500],
    ]);
    expect(bill.lines[2].chargeId).toEqual(chargeId);
    expect(bill.total).toBe(4520);
    expect(bill.usage.shippingMargin).toBe(65);
    expect(bill.revenue).toMatchObject({ monthlyFee: 3000, aiFee: 20, charges: 1500, shippingMargin: 65, total: 4585 });
    expect(JSON.stringify(bill.lines)).not.toMatch(/shipping/i);
  });

  it("pro-rates the monthly fee in the seller's first month", () => {
    const bill = calculateBill(NOV, data({ plans: [plan({ validFrom: pk("2026-11-21 15:00"), monthlyFee: 3000 })] }));
    // 21 Nov 15:00 → 30 Nov end: 10 days (rounded up) of 30
    expect(bill.revenue.monthlyFee).toBe(1000);
    expect(bill.lines[0].description).toContain("10 of 30 days");
  });

  it("uses the plan in force at each order; a mid-month 'apply now' change splits the rates", () => {
    const v1 = plan({ commissionPercent: 2, aiFeePerOrder: 5, validUntil: pk("2026-11-15 12:00"), isActive: false });
    const v2 = plan({ commissionPercent: 4, aiFeePerOrder: 10, monthlyFee: 1000, validFrom: pk("2026-11-15 12:00"), version: 2 });
    const bill = calculateBill(
      NOV,
      data({
        plans: [v1, v2],
        delivered: [delivered(10000, "2026-11-10 10:00"), delivered(10000, "2026-11-20 10:00")],
        ai: [{ sellerId: seller, createdAt: pk("2026-11-10 10:00") }, { sellerId: seller, createdAt: pk("2026-11-20 10:00") }],
      })
    );
    expect(bill.revenue).toMatchObject({ commission: 200 + 400, aiFee: 15, monthlyFee: 1000 });
    expect(bill.lines.filter((l) => l.type === "commission")).toHaveLength(2);
  });

  it("no plan, a free plan or an expired plan bills nothing", () => {
    const orders = [delivered(10000, "2026-11-10 10:00")];
    expect(calculateBill(NOV, data({ plans: [], delivered: orders })).total).toBe(0);
    expect(calculateBill(NOV, data({ plans: [plan({ planType: "free" })], delivered: orders })).total).toBe(0);
    expect(calculateBill(NOV, data({ plans: [plan({ validUntil: pk("2026-10-31 23:00") })], delivered: orders })).total).toBe(0);
  });

  it("planAt ignores withdrawn scheduled changes and picks the latest start", () => {
    const a = plan();
    const b = plan({ validFrom: pk("2026-12-01 00:00"), version: 2, cancelledAt: new Date() });
    const c = plan({ validFrom: pk("2026-12-01 00:00"), version: 3 });
    expect(planAt([a, b], pk("2026-12-05 10:00"))).toBe(a);
    expect(planAt([a, b, c], pk("2026-12-05 10:00"))).toBe(c);
    expect(planAt([a, b, c], pk("2026-11-30 23:59"))).toBe(a);
  });
});

describe("estimateMonth (invite / plan preview)", () => {
  it("prices the example month", () => {
    const e = estimateMonth({ planType: "custom", commissionPercent: 2.5, monthlyFee: 2000, aiFeePerOrder: 5, shippingMarkupPercent: 10, freeOrdersPerMonth: 50 }, EXAMPLE_MONTH);
    expect(e).toMatchObject({ billableOrders: 150, commission: 9375, monthlyFee: 2000, aiFee: 250, invoiceTotal: 11625, sellerParcelPrice: 275, shippingMargin: 5000, platformRevenue: 16625 });
    expect(estimateMonth({ planType: "free", commissionPercent: 5, monthlyFee: 999, aiFeePerOrder: 9, shippingMarkupPercent: 9, freeOrdersPerMonth: 0 }).platformRevenue).toBe(0);
  });
});
