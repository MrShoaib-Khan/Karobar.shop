import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { ORDER_STATUSES, ORDER_TRANSITIONS, type OrderStatus } from "@/constants/orders";
import { HttpError } from "@/lib/api";
import { decrypt, hashPhone, isEncrypted } from "@/lib/crypto";
import { Customer } from "@/models/Customer";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Product } from "@/models/Product";
import { User } from "@/models/User";
import { setCustomerBlocked } from "@/services/customers";
import { OutOfStockError } from "@/services/inventory";
import { createTestSeller } from "@/test/helpers";

import {
  ORDER_LOCKED_MESSAGE,
  RTO_WARNING_MESSAGE,
  addNote,
  cancelOrder,
  createOrder,
  exportOrdersCsv,
  getOrder,
  getOrderAudit,
  getOrderByNumber,
  listOrders,
  transitionOrder,
  updateOrder,
} from "./index";
import { agentActor, makeProduct, orderInput, sellerActor } from "./test-fixtures";

async function setup() {
  const { user } = await createTestSeller();
  const actor = sellerActor(user._id);
  return { sellerId: user._id, actor };
}

async function expectHttpError(promise: Promise<unknown>, status: number, code?: string): Promise<HttpError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(HttpError);
  const http = error as HttpError;
  expect(http.status).toBe(status);
  if (code) expect(http.code).toBe(code);
  return http;
}

const stockOf = async (id: unknown) => (await Product.findById(id).lean())!.stockQuantity;

describe("createOrder", () => {
  it("snapshots items with variant prices, computes totals and records everything", async () => {
    const { sellerId, actor } = await setup();
    const suit = await makeProduct(sellerId, {
      name: "Lawn suit",
      price: 3000,
      salePrice: 2800,
      stockQuantity: 10,
      variants: [
        { name: "Size", options: ["S", "M", "L"], priceModifier: 200 },
        { name: "Color", options: ["Red", "Blue"], priceModifier: 0 },
      ],
    });
    const scarf = await makeProduct(sellerId, { name: "Scarf", price: 900, stockQuantity: 5 });

    const order = await createOrder(
      sellerId,
      orderInput(
        [
          { productId: suit._id.toString(), quantity: 2, variantSelection: [{ name: "size", option: "m" }, { name: "Color", option: "Red" }] },
          { productId: scarf._id.toString(), quantity: 1 },
        ],
        { shippingFee: 250, discount: 100, customerNote: "Call before delivery", note: "VIP" }
      ),
      actor
    );

    expect(order.orderNumber).toBe("KRB-1001");
    expect(order.items[0]).toMatchObject({
      name: "Lawn suit",
      sku: suit.sku,
      unitPrice: 3000, // sale price 2800 + 200 size modifier
      quantity: 2,
      lineTotal: 6000,
      variantSelection: [
        { name: "Size", option: "M" },
        { name: "Color", option: "Red" },
      ],
    });
    expect(order).toMatchObject({ subtotal: 6900, shippingFee: 250, discount: 100, total: 7050, status: "pending", paymentMethod: "cod", paymentStatus: "unpaid", channel: "manual" });
    expect(order.customer).toMatchObject({ name: "Sana Malik", phone: "+923001112223" });
    expect(order.statusHistory).toEqual([expect.objectContaining({ status: "pending", by: expect.objectContaining({ type: "seller" }) })]);
    expect(order.notes[0].text).toBe("VIP");
    expect(order.allowedTransitions).toEqual(["confirmed", "cancelled"]);
    expect(order.editable).toBe(true);
    expect(order).not.toHaveProperty("_id");

    // confirmBy = createdAt + seller SLA (default 24h)
    expect(new Date(order.confirmBy!).getTime() - new Date(order.createdAt).getTime()).toBeGreaterThanOrEqual(24 * 3600_000 - 1000);

    expect(await stockOf(suit._id)).toBe(8);
    expect(await stockOf(scarf._id)).toBe(4);

    const raw = await Order.findById(order.id).lean();
    expect(raw!.stockReserved).toBe(true);
    expect(raw!.auditLog.map((a) => a.action)).toEqual(["order.created"]);

    const customer = await Customer.findById(order.customer.id).lean();
    expect(isEncrypted(customer!.phone)).toBe(true);
    expect(decrypt(customer!.phone!)).toBe("+923001112223");
    expect(customer!.phoneHash).toBe(hashPhone("+923001112223"));
    expect(isEncrypted(customer!.addresses[0].line1)).toBe(true);
    expect(customer!.addresses[0].city).toBe("Lahore");
    expect(customer!.stats.ordersCount).toBe(1);

    const notes = await Notification.find({ sellerId, type: "new_order" }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe("New order KRB-1001 — Rs 7,050");
    expect(notes[0].link).toBe(`/dashboard/orders/${order.id}`);
  });

  it("numbers orders per seller", async () => {
    const a = await setup();
    const b = await setup();
    const pa = await makeProduct(a.sellerId);
    const pb = await makeProduct(b.sellerId);
    const n1 = await createOrder(a.sellerId, orderInput([{ productId: pa._id.toString(), quantity: 1 }]), a.actor);
    const n2 = await createOrder(a.sellerId, orderInput([{ productId: pa._id.toString(), quantity: 1 }]), a.actor);
    const m1 = await createOrder(b.sellerId, orderInput([{ productId: pb._id.toString(), quantity: 1 }]), b.actor);
    expect([n1.orderNumber, n2.orderNumber, m1.orderNumber]).toEqual(["KRB-1001", "KRB-1002", "KRB-1001"]);
    expect((await getOrderByNumber(a.sellerId, "1002"))?.id).toBe(n2.id);
    expect(await getOrderByNumber(b.sellerId, "KRB-1002")).toBeNull();
  });

  it("reuses the customer by phone in any format", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId);
    const first = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }], { customer: { name: "Sana", phone: "0300 1112223" } }), actor);
    const second = await createOrder(
      sellerId,
      orderInput([{ productId: p._id.toString(), quantity: 1 }], {
        customer: { name: "Sana M.", phone: "+92 300 1112223" },
        shippingAddress: { line1: "Flat 9, Block C", city: "Karachi" },
      }),
      agentActor
    );
    expect(second.customer.id).toBe(first.customer.id);
    expect(await Customer.countDocuments({ sellerId })).toBe(1);
    const customer = await Customer.findById(first.customer.id).lean();
    expect(customer!.name).toBe("Sana");
    expect(customer!.stats.ordersCount).toBe(2);
    expect(customer!.addresses).toHaveLength(2);
    expect(second.createdBy).toEqual({ type: "agent", id: null });
  });

  it("rejects blocked customers", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { stockQuantity: 3 });
    const first = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor);
    await setCustomerBlocked(sellerId, first.customer.id, { blocked: true, reason: "Refused 3 parcels" });

    const err = await expectHttpError(createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor), 422, "CUSTOMER_BLOCKED");
    expect(err.message).toContain("Refused 3 parcels");
    expect(await stockOf(p._id)).toBe(2);
    expect(await Order.countDocuments({ sellerId })).toBe(1);
  });

  it("enforces the COD limit (default Rs 50,000, per-seller setting)", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { price: 30_000, stockQuantity: 10 });
    const line = [{ productId: p._id.toString(), quantity: 2 }];

    const err = await expectHttpError(createOrder(sellerId, orderInput(line), actor), 422, "COD_LIMIT");
    expect(err.message).toContain("Rs 50,000");
    expect(err.errors?.paymentMethod).toBeDefined();
    expect(await stockOf(p._id)).toBe(10);

    const prepaid = await createOrder(sellerId, orderInput(line, { paymentMethod: "bank_transfer" }), actor);
    expect(prepaid.total).toBe(60_000);

    await User.updateOne({ _id: sellerId }, { $set: { "settings.codLimit": 20_000 } });
    await expectHttpError(createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor), 422, "COD_LIMIT");
  });

  it("validates variants and draft products per line", async () => {
    const { sellerId, actor } = await setup();
    const shoe = await makeProduct(sellerId, { variants: [{ name: "Size", options: ["40", "41"], priceModifier: 0 }] });
    const draft = await makeProduct(sellerId, { status: "draft" });

    const err = await expectHttpError(
      createOrder(
        sellerId,
        orderInput([
          { productId: shoe._id.toString(), quantity: 1 },
          { productId: shoe._id.toString(), quantity: 1, variantSelection: [{ name: "Size", option: "45" }] },
          { productId: draft._id.toString(), quantity: 1 },
        ]),
        actor
      ),
      422,
      "PRODUCT_UNAVAILABLE"
    );
    expect(err.errors?.["items.0.variantSelection"]).toEqual(["Choose a size"]);
    expect(err.errors?.["items.1.variantSelection"]?.[0]).toContain('"45"');
    expect(err.errors?.["items.2.productId"]?.[0]).toContain("draft");
  });

  it("refuses archived (deleted) products with a plain message, but old orders keep them", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { name: "Old kurta", stockQuantity: 5 });
    const old = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor);
    await Product.updateOne({ _id: p._id }, { $set: { archivedAt: new Date(), status: "draft" } });

    const err = await expectHttpError(createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor), 422, "PRODUCT_UNAVAILABLE");
    expect(err.message).toBe("Old kurta was removed from your products and can't be ordered");

    // Editing the old order (same line) still works and keeps the snapshot.
    const edited = await updateOrder(sellerId, old.id, { items: [{ productId: p._id.toString(), quantity: 2 }] }, actor);
    expect(edited.items[0]).toMatchObject({ name: "Old kurta", quantity: 2 });
  });

  it("rejects the whole order when one line lacks stock — nothing changes", async () => {
    const { sellerId, actor } = await setup();
    const plenty = await makeProduct(sellerId, { name: "Plenty", stockQuantity: 10 });
    const short = await makeProduct(sellerId, { name: "Short", stockQuantity: 1 });

    const err = await expectHttpError(
      createOrder(
        sellerId,
        orderInput([
          { productId: plenty._id.toString(), quantity: 2 },
          { productId: short._id.toString(), quantity: 3 },
        ]),
        actor
      ),
      409,
      "OUT_OF_STOCK"
    );
    expect(err).toBeInstanceOf(OutOfStockError);
    expect((err as OutOfStockError).items).toEqual([{ productId: short._id.toString(), name: "Short", requested: 3, available: 1 }]);
    expect(err.errors).toEqual({ "items.1.quantity": ["Only 1 left"] });
    expect(await stockOf(plenty._id)).toBe(10);
    expect(await Order.countDocuments({ sellerId })).toBe(0);
    expect(await Customer.countDocuments({ sellerId })).toBe(0);

    const ok = await createOrder(sellerId, orderInput([{ productId: short._id.toString(), quantity: 1 }]), actor);
    expect(ok.orderNumber).toBe("KRB-1001"); // the failed attempt didn't use a number
  });

  it("sells the last item exactly once when two orders race", async () => {
    const { sellerId, actor } = await setup();
    const last = await makeProduct(sellerId, { name: "Last one", stockQuantity: 1 });
    const attempt = (phone: string) =>
      createOrder(sellerId, orderInput([{ productId: last._id.toString(), quantity: 1 }], { customer: { name: "Buyer", phone } }), actor);

    const results = await Promise.allSettled([attempt("03001230001"), attempt("03001230002"), attempt("03001230003")]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(2);
    for (const r of rejected) expect(r.reason).toBeInstanceOf(OutOfStockError);

    const product = await Product.findById(last._id).lean();
    expect(product!.stockQuantity).toBe(0);
    expect(product!.status).toBe("out_of_stock");
    expect(await Order.countDocuments({ sellerId })).toBe(1);
    expect(await Notification.countDocuments({ sellerId, type: "out_of_stock" })).toBe(1);
  });

  it("creates a low-stock notification when crossing the threshold", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { name: "Dupatta", stockQuantity: 4, lowStockThreshold: 2 });
    await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor); // 3 left
    expect(await Notification.countDocuments({ sellerId, type: "low_stock" })).toBe(0);
    await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor); // 2 left
    await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor); // 1 left
    const alerts = await Notification.find({ sellerId, type: "low_stock" }).lean();
    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toBe("Dupatta is running low");
  });
});

describe("transitionOrder", () => {
  async function orderIn(status: OrderStatus) {
    const ctx = await setup();
    const p = await makeProduct(ctx.sellerId, { stockQuantity: 5 });
    const order = await createOrder(ctx.sellerId, orderInput([{ productId: p._id.toString(), quantity: 2 }]), ctx.actor);
    const set: Record<string, unknown> = { status };
    if (!["pending", "confirmed", "processing"].includes(status)) set.pickedUpAt = new Date();
    if (status === "cancelled" || status === "returned") set.stockReserved = false;
    await Order.updateOne({ _id: order.id }, { $set: set });
    return { ...ctx, order, productId: p._id };
  }

  for (const from of ORDER_STATUSES) {
    for (const to of ORDER_STATUSES) {
      if (from === to) continue;
      const allowed = ORDER_TRANSITIONS[from].includes(to);
      it(`${from} → ${to} is ${allowed ? "allowed" : "refused"}`, async () => {
        const { sellerId, actor, order } = await orderIn(from);
        if (allowed) {
          const moved = await transitionOrder(sellerId, order.id, to, actor, { note: "ok" });
          expect(moved.status).toBe(to);
          expect(moved.statusHistory.at(-1)).toMatchObject({ status: to, note: "ok" });
        } else {
          await expectHttpError(transitionOrder(sellerId, order.id, to, actor), 409, "INVALID_TRANSITION");
          expect((await getOrder(sellerId, order.id)).status).toBe(from);
        }
      });
    }
  }

  it("walks the happy path with timestamps, history and audit", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { stockQuantity: 5 });
    const order = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor);
    await transitionOrder(sellerId, order.id, "confirmed", actor);
    await transitionOrder(sellerId, order.id, "processing", actor);
    const shipped = await transitionOrder(sellerId, order.id, "shipped", actor);
    expect(shipped.shippedAt).not.toBeNull();
    expect(shipped.pickedUpAt).not.toBeNull();
    expect(shipped.editable).toBe(false);
    const delivered = await transitionOrder(sellerId, order.id, "delivered", actor);
    expect(delivered.confirmedAt && delivered.deliveredAt).toBeTruthy();
    expect(delivered.statusHistory.map((h) => h.status)).toEqual(["pending", "confirmed", "processing", "shipped", "delivered"]);

    // Cash on delivery: delivered = the customer paid (self delivery → the seller has the cash).
    expect(delivered).toMatchObject({ paymentStatus: "paid", amountPaid: order.total });
    const auditLog = await getOrderAudit(sellerId, order.id);
    expect(auditLog[0]).toMatchObject({ action: "payment.received" });
    expect(auditLog[1]).toMatchObject({ action: "order.status_changed", changes: { status: { from: "shipped", to: "delivered" } } });
    expect(auditLog).toHaveLength(6);

    const customer = await Customer.findById(order.customer.id).lean();
    expect(customer!.stats).toMatchObject({ ordersCount: 1, deliveredCount: 1, totalSpent: order.total });
  });

  it("restocks on cancel (once) and on returned, not on return_initiated", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { stockQuantity: 5 });
    const a = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 2 }]), actor);
    expect(await stockOf(p._id)).toBe(3);
    const cancelled = await transitionOrder(sellerId, a.id, "cancelled", actor, { reason: "Customer changed mind" });
    expect(cancelled.cancelReason).toBe("Customer changed mind");
    expect(cancelled.cancelledAt).not.toBeNull();
    expect(await stockOf(p._id)).toBe(5);

    const b = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 5 }], { customer: { name: "Ali", phone: "03214445556" } }), actor);
    expect((await Product.findById(p._id).lean())!.status).toBe("out_of_stock");
    for (const s of ["confirmed", "processing", "shipped", "return_initiated"] as const) await transitionOrder(sellerId, b.id, s, actor);
    expect(await stockOf(p._id)).toBe(0);
    await transitionOrder(sellerId, b.id, "returned", actor);
    const product = await Product.findById(p._id).lean();
    expect(product!.stockQuantity).toBe(5);
    expect(product!.status).toBe("active");
    expect((await Order.findById(b.id).lean())!.stockReserved).toBe(false);
  });
});

describe("cancelOrder", () => {
  it("cancels and restocks before pickup", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { stockQuantity: 2 });
    const order = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 2 }]), actor);
    await transitionOrder(sellerId, order.id, "confirmed", actor);
    const res = await cancelOrder(sellerId, order.id, actor, { reason: "Duplicate order" });
    expect(res.status).toBe("cancelled");
    expect(await stockOf(p._id)).toBe(2);
    await expectHttpError(cancelOrder(sellerId, order.id, actor), 409, "INVALID_TRANSITION");
  });

  it("after pickup: refuses with the RTO warning unless acceptRto", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { stockQuantity: 2 });
    const order = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor);
    for (const s of ["confirmed", "processing", "shipped"] as const) await transitionOrder(sellerId, order.id, s, actor);

    const err = await expectHttpError(cancelOrder(sellerId, order.id, actor), 409, "RTO_WARNING");
    expect(err.message).toBe(RTO_WARNING_MESSAGE);
    await expectHttpError(transitionOrder(sellerId, order.id, "cancelled", actor), 409);

    const res = await cancelOrder(sellerId, order.id, actor, { acceptRto: true, reason: "Customer refused on call" });
    expect(res.status).toBe("return_initiated");
    expect(res.statusHistory.at(-1)?.note).toContain("Customer refused on call");
    expect(await stockOf(p._id)).toBe(1); // parcel isn't back yet
    const auditLog = await getOrderAudit(sellerId, order.id);
    expect(auditLog[0].action).toBe("order.cancelled_after_pickup");

    await transitionOrder(sellerId, order.id, "returned", actor);
    expect(await stockOf(p._id)).toBe(2);
  });

  it("refuses delivered orders", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId);
    const order = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }]), actor);
    for (const s of ["confirmed", "processing", "shipped", "delivered"] as const) await transitionOrder(sellerId, order.id, s, actor);
    await expectHttpError(cancelOrder(sellerId, order.id, actor, { acceptRto: true }), 409, "INVALID_TRANSITION");
  });
});

describe("updateOrder", () => {
  it("edits before pickup: totals, stock deltas and field-level audit", async () => {
    const { sellerId, actor } = await setup();
    const a = await makeProduct(sellerId, { name: "Kurta", price: 2000, stockQuantity: 10 });
    const b = await makeProduct(sellerId, { name: "Shawl", price: 1500, stockQuantity: 10 });
    const order = await createOrder(sellerId, orderInput([{ productId: a._id.toString(), quantity: 2 }], { shippingFee: 200 }), actor);
    await Product.updateOne({ _id: a._id }, { $set: { price: 9999 } }); // later price change must not reprice the existing line

    const updated = await updateOrder(
      sellerId,
      order.id,
      {
        items: [
          { productId: a._id.toString(), quantity: 1 },
          { productId: b._id.toString(), quantity: 3 },
        ],
        discount: 500,
        shippingAddress: { line1: "House 9, Street 4", city: "Islamabad" },
      },
      actor
    );
    expect(updated.items.map((i) => [i.name, i.unitPrice, i.quantity])).toEqual([
      ["Kurta", 2000, 1],
      ["Shawl", 1500, 3],
    ]);
    expect(updated).toMatchObject({ subtotal: 6500, shippingFee: 200, discount: 500, total: 6200 });
    expect(updated.items[0].id).toBe(order.items[0].id);
    expect(await stockOf(a._id)).toBe(9);
    expect(await stockOf(b._id)).toBe(7);

    const [entry] = await getOrderAudit(sellerId, order.id);
    expect(entry.action).toBe("order.updated");
    expect(entry.changes).toMatchObject({
      items: { from: "2× Kurta", to: "1× Kurta, 3× Shawl" },
      subtotal: { from: 4000, to: 6500 },
      discount: { from: 0, to: 500 },
      total: { from: 4200, to: 6200 },
      address: { to: "House 9, Street 4, Islamabad" },
    });
    expect(entry.changes).not.toHaveProperty("shippingFee");
  });

  it("maps a stock shortfall in an edit to the line", async () => {
    const { sellerId, actor } = await setup();
    const a = await makeProduct(sellerId, { stockQuantity: 3 });
    const order = await createOrder(sellerId, orderInput([{ productId: a._id.toString(), quantity: 2 }]), actor);
    const err = await expectHttpError(updateOrder(sellerId, order.id, { items: [{ productId: a._id.toString(), quantity: 4 }] }, actor), 409, "OUT_OF_STOCK");
    expect(err.errors).toEqual({ "items.0.quantity": ["Only 1 left"] });
    expect(await stockOf(a._id)).toBe(1);
  });

  it("moves the order to another customer when the phone changes", async () => {
    const { sellerId, actor } = await setup();
    const a = await makeProduct(sellerId);
    const order = await createOrder(sellerId, orderInput([{ productId: a._id.toString(), quantity: 1 }]), actor);
    const updated = await updateOrder(sellerId, order.id, { customer: { name: "Bilal", phone: "03334445556" } }, actor);
    expect(updated.customer.id).not.toBe(order.customer.id);
    expect((await Customer.findById(order.customer.id).lean())!.stats.ordersCount).toBe(0);
    expect((await Customer.findById(updated.customer.id).lean())!.stats.ordersCount).toBe(1);
  });

  it("is locked after pickup", async () => {
    const { sellerId, actor } = await setup();
    const a = await makeProduct(sellerId);
    const order = await createOrder(sellerId, orderInput([{ productId: a._id.toString(), quantity: 1 }]), actor);
    for (const s of ["confirmed", "processing", "shipped"] as const) await transitionOrder(sellerId, order.id, s, actor);
    const err = await expectHttpError(updateOrder(sellerId, order.id, { discount: 10 }, actor), 409, "ORDER_LOCKED");
    expect(err.message).toBe(ORDER_LOCKED_MESSAGE);

    // A courier pickup recorded while still "processing" also locks it.
    const other = await createOrder(sellerId, orderInput([{ productId: a._id.toString(), quantity: 1 }]), actor);
    await Order.updateOne({ _id: other.id }, { $set: { status: "processing", pickedUpAt: new Date() } });
    await expectHttpError(updateOrder(sellerId, other.id, { discount: 10 }, actor), 409, "ORDER_LOCKED");
  });

  it("checks the COD limit when the total grows", async () => {
    const { sellerId, actor } = await setup();
    const a = await makeProduct(sellerId, { price: 20_000 });
    const order = await createOrder(sellerId, orderInput([{ productId: a._id.toString(), quantity: 2 }]), actor);
    await expectHttpError(updateOrder(sellerId, order.id, { items: [{ productId: a._id.toString(), quantity: 3 }] }, actor), 422, "COD_LIMIT");
    const prepaid = await updateOrder(sellerId, order.id, { items: [{ productId: a._id.toString(), quantity: 3 }], paymentMethod: "jazzcash" }, actor);
    expect(prepaid.total).toBe(60_000);
  });
});

describe("notes, list, export", () => {
  it("adds internal notes with an audit entry", async () => {
    const { sellerId, actor } = await setup();
    const a = await makeProduct(sellerId);
    const order = await createOrder(sellerId, orderInput([{ productId: a._id.toString(), quantity: 1 }]), actor);
    const note = await addNote(sellerId, order.id, "Customer wants gift wrap", actor);
    expect(note).toMatchObject({ text: "Customer wants gift wrap", by: { type: "seller" } });
    expect((await getOrder(sellerId, order.id)).notes.map((n) => n.text)).toEqual(["Customer wants gift wrap"]);
    expect((await getOrderAudit(sellerId, order.id))[0]).toMatchObject({ action: "order.note_added", note: "Customer wants gift wrap" });
  });

  it("filters, searches, paginates and counts per status", async () => {
    const { sellerId, actor } = await setup();
    const other = await setup();
    const p = await makeProduct(sellerId, { stockQuantity: 100 });
    const op = await makeProduct(other.sellerId, { stockQuantity: 100 });
    await createOrder(other.sellerId, orderInput([{ productId: op._id.toString(), quantity: 1 }]), other.actor);

    const mk = (name: string, phone: string, extra: object = {}) =>
      createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }], { customer: { name, phone }, ...extra }), actor);
    const o1 = await mk("Ayesha Khan", "03001234561");
    const o2 = await mk("Bilal Ahmed", "03111234562", { channel: "whatsapp", paymentMethod: "jazzcash" });
    const o3 = await mk("Ayesha Noor", "03211234563", { channel: "instagram" });
    await transitionOrder(sellerId, o2.id, "confirmed", actor);
    await cancelOrder(sellerId, o3.id, actor);
    await Order.collection.updateOne({ _id: new Types.ObjectId(o1.id) }, { $set: { createdAt: new Date("2026-11-01T10:00:00+05:00") } });

    const all = await listOrders(sellerId);
    expect(all.total).toBe(3);
    expect(all.counts).toMatchObject({ all: 3, pending: 1, confirmed: 1, cancelled: 1, shipped: 0 });
    expect(all.items[0]).toMatchObject({ customer: { name: "Ayesha Noor" }, city: "Lahore", itemsCount: 1 });

    expect((await listOrders(sellerId, { status: "pending" })).items.map((o) => o.id)).toEqual([o1.id]);
    expect((await listOrders(sellerId, { channel: "whatsapp" })).items.map((o) => o.id)).toEqual([o2.id]);
    expect((await listOrders(sellerId, { paymentMethod: "jazzcash" })).total).toBe(1);
    expect((await listOrders(sellerId, { paymentStatus: "unpaid" })).total).toBe(3);
    expect((await listOrders(sellerId, { search: "ayesha" })).total).toBe(2);
    expect((await listOrders(sellerId, { search: o2.orderNumber })).items[0].id).toBe(o2.id);
    expect((await listOrders(sellerId, { search: "0311 1234562" })).items.map((o) => o.id)).toEqual([o2.id]);
    expect((await listOrders(sellerId, { search: "1234563" })).items.map((o) => o.id)).toEqual([o3.id]);

    const ranged = await listOrders(sellerId, { from: "2026-11-01", to: "2026-11-01" });
    expect(ranged.items.map((o) => o.id)).toEqual([o1.id]);
    const searchCounts = await listOrders(sellerId, { search: "ayesha", status: "cancelled" });
    expect(searchCounts.total).toBe(1);
    expect(searchCounts.counts).toMatchObject({ all: 2, pending: 1, cancelled: 1, confirmed: 0 });

    const page2 = await listOrders(sellerId, { limit: 2, page: 2 });
    expect(page2).toMatchObject({ total: 3, page: 2, limit: 2, totalPages: 2 });
    expect(page2.items).toHaveLength(1);
  });

  it("exports CSV with the same filters", async () => {
    const { sellerId, actor } = await setup();
    const p = await makeProduct(sellerId, { name: "Chiffon, \"premium\"", price: 4500, stockQuantity: 10 });
    await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 2 }], { customer: { name: "=HYPERLINK(1)", phone: "03001234567" } }), actor);
    const second = await createOrder(sellerId, orderInput([{ productId: p._id.toString(), quantity: 1 }], { customer: { name: "Zara", phone: "03001234568" } }), actor);
    await transitionOrder(sellerId, second.id, "confirmed", actor);

    const { csv, count, filename } = await exportOrdersCsv(sellerId);
    expect(count).toBe(2);
    expect(filename).toMatch(/^orders-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(csv.startsWith("﻿\"Order\",\"Date\",\"Status\"")).toBe(true);
    const rows = csv.trim().split("\r\n");
    expect(rows).toHaveLength(3);
    expect(rows[2]).toContain('"\'=HYPERLINK(1)"');
    expect(rows[2]).toContain('"2x Chiffon, ""premium"""');
    expect(rows[2]).toContain('"0300 1234567"');
    expect(rows[2]).toContain('"9000"');

    const confirmed = await exportOrdersCsv(sellerId, { status: "confirmed" });
    expect(confirmed.count).toBe(1);
    expect(confirmed.csv).toContain("Zara");
  });
});
