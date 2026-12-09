import { describe, expect, it } from "vitest";

import { HttpError } from "@/lib/api";
import { decrypt, isEncrypted } from "@/lib/crypto";
import { Customer } from "@/models/Customer";
import { createOrder, transitionOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { createTestSeller } from "@/test/helpers";
import { CUSTOMER_SEGMENTS, type CustomerSegment } from "@/types/customer";

import { createCustomer, getCustomer, listCustomers, lookupCustomerByPhone, setCustomerBlocked, updateCustomer } from "./index";
import { customerSegment, segmentFilter } from "./segments";

const DAY = 24 * 3600_000;
const now = new Date("2026-12-09T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY);

describe("customer segments", () => {
  it("applies the rule", () => {
    expect(customerSegment({ ordersCount: 0, totalSpent: 0, lastOrderAt: null }, now)).toBe("new");
    expect(customerSegment({ ordersCount: 1, totalSpent: 3000, lastOrderAt: daysAgo(3) }, now)).toBe("new");
    expect(customerSegment({ ordersCount: 2, totalSpent: 3000, lastOrderAt: daysAgo(3) }, now)).toBe("regular");
    expect(customerSegment({ ordersCount: 5, totalSpent: 9000, lastOrderAt: daysAgo(3) }, now)).toBe("vip");
    expect(customerSegment({ ordersCount: 1, totalSpent: 50_000, lastOrderAt: daysAgo(3) }, now)).toBe("vip");
    expect(customerSegment({ ordersCount: 9, totalSpent: 90_000, lastOrderAt: daysAgo(61) }, now)).toBe("at_risk");
    expect(customerSegment({ ordersCount: 1, totalSpent: 0, lastOrderAt: daysAgo(59) }, now)).toBe("new");
  });

  it("the Mongo filter selects exactly the same customers", async () => {
    const { user } = await createTestSeller();
    const cases = [
      { ordersCount: 0, totalSpent: 0, lastOrderAt: null },
      { ordersCount: 1, totalSpent: 2000, lastOrderAt: daysAgo(1) },
      { ordersCount: 1, totalSpent: 60_000, lastOrderAt: daysAgo(1) },
      { ordersCount: 3, totalSpent: 9000, lastOrderAt: daysAgo(10) },
      { ordersCount: 5, totalSpent: 9000, lastOrderAt: daysAgo(10) },
      { ordersCount: 7, totalSpent: 80_000, lastOrderAt: daysAgo(90) },
      { ordersCount: 2, totalSpent: 0, lastOrderAt: daysAgo(61) },
    ];
    const docs = await Customer.insertMany(cases.map((stats, i) => ({ sellerId: user._id, name: `C${i}`, stats })));
    for (const segment of CUSTOMER_SEGMENTS) {
      const expected = docs.filter((d) => customerSegment(d.stats, now) === segment).map((d) => d._id.toString()).sort();
      const found = (await Customer.find({ $and: [{ sellerId: user._id }, segmentFilter(segment as CustomerSegment, now)] }).lean()).map((d) => d._id.toString()).sort();
      expect(found, segment).toEqual(expected);
    }
  });
});

describe("customers service", () => {
  it("creates with encrypted phone/address, rejects duplicates, looks up by phone", async () => {
    const { user } = await createTestSeller();
    const created = await createCustomer(user._id, {
      name: "Hina Shah",
      phone: "+923451234567",
      email: "hina@example.com",
      addresses: [{ line1: "House 12, Street 3", city: "Multan", landmark: "Near Chowk" }],
    });
    expect(created).toMatchObject({ name: "Hina Shah", phone: "+923451234567", segment: "new", status: "active", riskScore: 0 });
    expect(created.addresses[0]).toEqual({ line1: "House 12, Street 3", city: "Multan", landmark: "Near Chowk" });

    const raw = await Customer.findById(created.id).lean();
    expect(isEncrypted(raw!.phone)).toBe(true);
    expect(isEncrypted(raw!.addresses[0].line1)).toBe(true);
    expect(isEncrypted(raw!.addresses[0].landmark)).toBe(true);
    expect(decrypt(raw!.addresses[0].line1)).toBe("House 12, Street 3");

    await expect(createCustomer(user._id, { name: "Copy", phone: "+923451234567" })).rejects.toMatchObject({ status: 409 });
    expect((await lookupCustomerByPhone(user._id, "0345 1234567"))?.id).toBe(created.id);
    expect(await lookupCustomerByPhone(user._id, "0345 0000000")).toBeNull();

    const { user: other } = await createTestSeller();
    expect(await lookupCustomerByPhone(other._id, "03451234567")).toBeNull();
    const theirs = await createCustomer(other._id, { name: "Same phone, other shop", phone: "03451234567" });
    expect(theirs.id).not.toBe(created.id);
  });

  it("updates fields and phone, refusing a phone used by another customer", async () => {
    const { user } = await createTestSeller();
    const a = await createCustomer(user._id, { name: "Amna", phone: "03001110001" });
    await createCustomer(user._id, { name: "Bina", phone: "03001110002" });
    const updated = await updateCustomer(user._id, a.id, { name: "Asma", phone: "03001110009", notes: "Prefers evening calls" });
    expect(updated).toMatchObject({ name: "Asma", phone: "+923001110009", notes: "Prefers evening calls" });
    await expect(updateCustomer(user._id, a.id, { phone: "0300 1110002" })).rejects.toMatchObject({ status: 409 });
  });

  it("blocks and unblocks with a reason", async () => {
    const { user } = await createTestSeller();
    const c = await createCustomer(user._id, { name: "Chand", phone: "03001110003" });
    const blocked = await setCustomerBlocked(user._id, c.id, { blocked: true, reason: "Fake orders" });
    expect(blocked).toMatchObject({ isBlocked: true, status: "blocked", blockedReason: "Fake orders" });
    expect(blocked.blockedAt).not.toBeNull();
    await expect(setCustomerBlocked(user._id, c.id, { blocked: true, reason: "x" })).rejects.toBeInstanceOf(HttpError);
    const unblocked = await setCustomerBlocked(user._id, c.id, { blocked: false });
    expect(unblocked).toMatchObject({ isBlocked: false, blockedReason: null, blockedAt: null });
  });

  it("derives totals from orders and lists with search, segment, status and counts", async () => {
    const { user } = await createTestSeller();
    const actor = sellerActor(user._id);
    const p = await makeProduct(user._id, { price: 12_000, stockQuantity: 100 });
    const line = [{ productId: p._id.toString(), quantity: 1 }];
    const buy = (name: string, phone: string) => createOrder(user._id, orderInput(line, { customer: { name, phone } }), actor);
    const deliver = async (id: string) => {
      for (const s of ["confirmed", "processing", "shipped", "delivered"] as const) await transitionOrder(user._id, id, s, actor);
    };

    // VIP by spend: 5 delivered orders × 12,000
    const vipOrders = [];
    for (let i = 0; i < 5; i++) vipOrders.push(await buy("Vip Customer", "03009990001"));
    for (const o of vipOrders.slice(0, 4)) await deliver(o.id);
    // Regular: 2 orders, one delivered
    const r1 = await buy("Regular Rani", "03009990002");
    await buy("Regular Rani", "03009990002");
    await deliver(r1.id);
    // New: 1 order
    await buy("Newbie", "03009990003");
    // Blocked + at risk: old order
    const old = await buy("Old Timer", "03009990004");
    await Customer.updateOne({ _id: old.customer.id }, { $set: { "stats.lastOrderAt": daysAgo(100) } });
    await setCustomerBlocked(user._id, old.customer.id, { blocked: true, reason: "Refused parcels" });

    const vip = await getCustomer(user._id, vipOrders[0].customer.id);
    expect(vip.customer.stats).toMatchObject({ ordersCount: 5, deliveredCount: 4, totalSpent: 48_000, averageOrderValue: 12_000 });
    expect(vip.customer.segment).toBe("vip");
    expect(vip.orders).toHaveLength(5);
    expect(vip.orders[0]).toMatchObject({ orderNumber: vipOrders[4].orderNumber });

    const list = await listCustomers(user._id, {}, now);
    expect(list.total).toBe(4);
    expect(list.counts).toMatchObject({ all: 4, vip: 1, regular: 1, new: 1, at_risk: 1, blocked: 1 });
    expect((await listCustomers(user._id, { segment: "regular" }, now)).items.map((c) => c.name)).toEqual(["Regular Rani"]);
    expect((await listCustomers(user._id, { segment: "at_risk" }, now)).items.map((c) => c.name)).toEqual(["Old Timer"]);
    expect((await listCustomers(user._id, { status: "blocked" }, now)).items.map((c) => c.name)).toEqual(["Old Timer"]);
    expect((await listCustomers(user._id, { status: "active" }, now)).total).toBe(3);
    expect((await listCustomers(user._id, { search: "rani" }, now)).items).toHaveLength(1);
    expect((await listCustomers(user._id, { search: "0300 9990003" }, now)).items.map((c) => c.name)).toEqual(["Newbie"]);
    const paged = await listCustomers(user._id, { limit: 3, page: 2 }, now);
    expect(paged).toMatchObject({ total: 4, totalPages: 2 });
    expect(paged.items).toHaveLength(1);
  });

  it("404s for another seller's customer", async () => {
    const { user } = await createTestSeller();
    const { user: other } = await createTestSeller();
    const c = await createCustomer(user._id, { name: "Mine", phone: "03001110004" });
    await expect(getCustomer(other._id, c.id)).rejects.toMatchObject({ status: 404 });
    await expect(updateCustomer(other._id, c.id, { name: "Hacked" })).rejects.toMatchObject({ status: 404 });
    await expect(setCustomerBlocked(other._id, c.id, { blocked: true, reason: "x" })).rejects.toMatchObject({ status: 404 });
    await expect(getCustomer(user._id, "not-an-id")).rejects.toMatchObject({ status: 404 });
  });
});
