import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import { Counter, formatOrderNumber, nextOrderNumber, nextSequence } from "./Counter";
import { Product, syncStockStatus, unitPriceFor } from "./Product";
import { Invite } from "./Invite";
import { FREE_PLAN_TERMS } from "./PricingPlan";

describe("counters", () => {
  it("issues KRB-1001, KRB-1002… per seller", async () => {
    const a = new mongoose.Types.ObjectId();
    const b = new mongoose.Types.ObjectId();
    expect(await nextOrderNumber(a)).toBe("KRB-1001");
    expect(await nextOrderNumber(a)).toBe("KRB-1002");
    expect(await nextOrderNumber(b)).toBe("KRB-1001");
    expect(formatOrderNumber(1234)).toBe("KRB-1234");
  });

  it("is atomic under concurrency", async () => {
    const seller = new mongoose.Types.ObjectId();
    const values = await Promise.all(Array.from({ length: 25 }, () => nextSequence(seller, "concurrent")));
    expect(new Set(values).size).toBe(25);
    expect(Math.max(...values)).toBe(25);
    expect(await Counter.countDocuments({ sellerId: seller })).toBe(1);
  });

  it("supports global counters (sellerId null)", async () => {
    expect(await nextSequence(null, "invoice")).toBe(1);
    expect(await nextSequence(null, "invoice")).toBe(2);
  });
});

describe("Product", () => {
  it("auto-toggles out_of_stock and computes variant prices", async () => {
    const sellerId = new mongoose.Types.ObjectId();
    const p = await Product.create({
      sellerId,
      name: "Lawn Suit",
      slug: "lawn-suit",
      price: 3500,
      stockQuantity: 0,
      variants: [{ name: "Size", options: ["S", "M", "L"], priceModifier: 200 }],
    });
    expect(p.status).toBe("out_of_stock");

    await Product.updateOne({ _id: p._id }, { $inc: { stockQuantity: 5 } });
    await syncStockStatus(p._id);
    expect((await Product.findById(p._id).lean())?.status).toBe("active");

    expect(unitPriceFor(p, [{ name: "Size", option: "L" }])).toBe(3700);
    expect(unitPriceFor({ ...p.toObject(), salePrice: 3000 }, [])).toBe(3000);
  });

  it("rejects non-integer prices and more than 5 images", async () => {
    const sellerId = new mongoose.Types.ObjectId();
    await expect(Product.create({ sellerId, name: "X", slug: "x", price: 99.5 })).rejects.toThrow(/whole number/);
    const images = Array.from({ length: 6 }, () => new mongoose.Types.ObjectId());
    await expect(Product.create({ sellerId, name: "Y", slug: "y", price: 100, images })).rejects.toThrow(/At most 5 images/);
  });
});

describe("Invite", () => {
  it("needs an email or phone and stores a plan", async () => {
    const invitedBy = new mongoose.Types.ObjectId();
    await expect(Invite.create({ businessName: "Shop", tokenHash: "h1", invitedBy, plan: FREE_PLAN_TERMS })).rejects.toThrow(/email or a phone/);
    const invite = await Invite.create({ email: "a@b.co", businessName: "Shop", tokenHash: "h2", invitedBy, plan: { planType: "custom", commissionPercent: 2, monthlyFee: 3000 } });
    expect(invite.plan.planType).toBe("custom");
    expect(invite.status).toBe("pending");
    expect(invite.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });
});

describe("models index", () => {
  it("registers every Phase 3 model", async () => {
    const models = await import("./index");
    for (const name of ["Shipment", "ShippingSettings", "Payment", "PaymentSettings", "CodRemittance", "LedgerEntry", "Refund", "ReturnRequest", "ReturnPolicy", "Claim"]) {
      expect(models, name).toHaveProperty(name);
      expect(mongoose.models[name], name).toBeDefined();
    }
  });
});
