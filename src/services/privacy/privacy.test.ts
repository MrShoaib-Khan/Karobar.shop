import mongoose, { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { POST as anonymizeRoute } from "@/app/(backend)/api/customers/[id]/anonymize/route";
import { saveFile, getFile } from "@/lib/storage";
import { Conversation } from "@/models/Conversation";
import { Customer } from "@/models/Customer";
import { Message } from "@/models/Message";
import { Notification } from "@/models/Notification";
import { Order } from "@/models/Order";
import { Payment } from "@/models/Payment";
import { Refund } from "@/models/Refund";
import { ReturnRequest } from "@/models/ReturnRequest";
import { Shipment } from "@/models/Shipment";
import { getCustomer } from "@/services/customers";
import { createOrder, transitionOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { setupSeller, uniquePhone } from "@/services/returns/test-fixtures";
import { callRoute, makeRequest } from "@/test/helpers";

import { DELETED_CUSTOMER_NAME, PrivacyLog, REMOVED_TEXT, anonymizeCustomer } from ".";

const NAME = "Ayesha Targetwali";
const LINE1 = "House 77 Targetwali Street";
const LANDMARK = "Near Targetwali Mosque";

async function orderFor(sellerId: Types.ObjectId, customer: { name: string; phone: string }, upTo: "pending" | "delivered" = "delivered", line1 = LINE1) {
  const p = await makeProduct(sellerId, { price: 2500 });
  const actor = sellerActor(sellerId);
  let order = await createOrder(
    sellerId,
    orderInput([{ productId: p._id.toString(), quantity: 2 }], {
      customer,
      shippingFee: 200,
      shippingAddress: { line1, landmark: LANDMARK, area: "Gulberg", city: "Lahore", province: "Punjab" },
      customerNote: `Call ${customer.name} before coming`,
    }),
    actor
  );
  if (upTo === "delivered") for (const to of ["confirmed", "processing", "shipped", "delivered"] as const) order = await transitionOrder(sellerId, order.id, to, actor);
  return order;
}

/** Everything stored for a seller, as one JSON string (to search for leftovers). */
async function dumpSeller(sellerId: Types.ObjectId) {
  const db = mongoose.connection.db!;
  const names = ["customers", "orders", "shipments", "conversations", "messages", "payments", "returnrequests", "refunds", "notifications"];
  const out: unknown[] = [];
  for (const n of names) out.push(await db.collection(n).find({ sellerId }).toArray());
  return JSON.stringify(out);
}

async function richCustomer(sellerId: Types.ObjectId) {
  const phone = uniquePhone();
  const order = await orderFor(sellerId, { name: NAME, phone });
  const customer = (await Customer.findOne({ sellerId, name: NAME }).lean())!;
  const e164 = (await getCustomer(sellerId, customer._id.toString())).customer.phone!;
  await Customer.updateOne({ _id: customer._id }, { $set: { notes: `${NAME} prefers evening calls`, tags: ["vip"], email: "ayesha@example.com", channelHandles: [{ channel: "whatsapp", handle: e164.slice(1) }] } });

  const convo = await Conversation.create({ sellerId, channelType: "whatsapp", customerHandle: e164.slice(1), customerId: customer._id, customerName: NAME, lastMessagePreview: `${LINE1}`, addressHint: { lat: 31.5, lng: 74.3, address: LINE1 }, agentState: { name: NAME } });
  await Order.updateOne({ _id: order.id }, { $set: { conversationId: convo._id } });
  const file = await saveFile(Buffer.from("voice"), { filename: "v.ogg", contentType: "audio/ogg", sellerId, visibility: "private" });
  await Message.create([
    { sellerId, conversationId: convo._id, direction: "inbound", sender: "customer", text: `Mera naam ${NAME} hai, address ${LINE1}` },
    { sellerId, conversationId: convo._id, direction: "inbound", sender: "customer", type: "audio", media: { fileId: file.id, mimeType: "audio/ogg" } },
    { sellerId, conversationId: convo._id, direction: "outbound", sender: "agent", text: `Shukriya ${NAME}!`, template: { name: "order_update", language: "ur", params: [NAME] } },
  ]);
  await Shipment.collection.insertOne({ sellerId, orderId: new Types.ObjectId(order.id), destination: { name: NAME, phone: e164, line1: LINE1, landmark: LANDMARK, city: "Lahore" }, codAmount: order.total, status: "delivered" });
  await Payment.create({ sellerId, orderId: order.id, customerId: customer._id, method: "bank_transfer", amount: 1000, expectedAmount: order.total, status: "verified", proof: { senderName: NAME, reference: "TRX-1" }, raw: { msisdn: e164 } });
  await ReturnRequest.create({
    sellerId,
    orderId: order.id,
    customerId: customer._id,
    reason: "damaged",
    description: `${NAME} says it arrived torn`,
    requestedBy: { type: "customer", id: null },
    refundAccount: { method: "jazzcash", accountTitle: NAME, accountNumber: "03001234567" },
    infoRequest: { question: "Photo?", askedAt: new Date(), answer: `Sent from ${LINE1}`, photos: [] },
    escalation: { at: new Date(), reason: `${NAME} is unhappy` },
  });
  await Refund.create({ sellerId, orderId: order.id, customerId: customer._id, amount: 500, method: "jazzcash", destination: { accountTitle: NAME, accountNumber: "03001234567" } });
  return { customer, order, convo, phone: e164, fileId: file.id };
}

describe("anonymizeCustomer", () => {
  it("removes the customer's PII everywhere it was copied and keeps amounts and statuses", async () => {
    const { sellerId, cookie } = await setupSeller();
    const { customer, order, convo, phone, fileId } = await richCustomer(sellerId);
    const before = await dumpSeller(sellerId);
    expect(before).toContain(NAME);

    const res = await callRoute(anonymizeRoute, makeRequest(`/api/customers/${customer._id}/anonymize`, { cookie, body: { confirm: true } }), { id: customer._id.toString() });
    expect(res.status).toBe(200);
    // payments: 2 — the bank transfer above plus the cash-on-delivery payment recorded on delivery (src/services/payments/cod.ts).
    expect(res.body.data).toMatchObject({ orders: 1, shipments: 1, conversations: 1, messages: 3, payments: 2, returns: 1, refunds: 1, files: 1 });

    const after = await dumpSeller(sellerId);
    for (const pii of [NAME, LINE1, LANDMARK, phone, phone.slice(1), "ayesha@example.com", "03001234567"]) expect(after).not.toContain(pii);

    const c = (await Customer.findById(customer._id).lean())!;
    expect(c).toMatchObject({ name: DELETED_CUSTOMER_NAME, phone: null, phoneHash: null, email: null, channelHandles: [], addresses: [], tags: [] });
    expect(c.notes).toBeUndefined();
    expect(c.anonymizedAt).toBeInstanceOf(Date);
    expect(c.stats.ordersCount).toBe(1);
    expect(c.stats.totalSpent).toBe(order.total);

    const o = (await Order.findById(order.id).lean())!;
    expect(o).toMatchObject({ status: "delivered", total: order.total, subtotal: 5000, shippingFee: 200, orderNumber: order.orderNumber });
    expect(o.customerSnapshot).toMatchObject({ name: DELETED_CUSTOMER_NAME, phone: null });
    expect(o.shippingAddress).toEqual({ line1: REMOVED_TEXT, city: "Lahore", province: "Punjab", cityId: null, location: null });
    expect(o.customerNote).toBeUndefined();
    expect((await Shipment.findOne({ orderId: o._id }).lean())!.destination).toEqual({ line1: REMOVED_TEXT, city: "Lahore", cityId: null, location: null });
    expect((await Message.find({ conversationId: convo._id }).lean()).map((m) => [m.text, m.media ?? null, m.template?.params ?? []])).toEqual([
      [REMOVED_TEXT, null, []],
      [REMOVED_TEXT, null, []],
      [REMOVED_TEXT, null, []],
    ]);
    expect(o.items).toHaveLength(1);
    expect(o.auditLog.at(-1)).toMatchObject({ action: "customer.anonymized", actor: { type: "seller" } });

    const conv = (await Conversation.findById(convo._id).lean())!;
    expect(conv).toMatchObject({ customerName: DELETED_CUSTOMER_NAME, addressHint: null, agentState: null, lastMessagePreview: null });
    expect(conv.customerHandle).toBe(`deleted:${convo._id}`);
    expect(await getFile(fileId)).toBeNull();

    expect(await Payment.findOne({ orderId: order.id, method: "bank_transfer" }).lean()).toMatchObject({ amount: 1000, status: "verified", proof: { senderName: null, reference: "TRX-1" } });
    expect(await Refund.findOne({ orderId: order.id }).lean()).toMatchObject({ amount: 500, destination: null });
    expect(await ReturnRequest.findOne({ orderId: order.id }).lean()).toMatchObject({ reason: "damaged", refundAccount: null });

    const log = await PrivacyLog.find({ sellerId }).lean();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: "customer.anonymized", customerId: customer._id, counts: { orders: 1 } });
    expect(JSON.stringify(log)).not.toContain(NAME);

    // The detail page still works and a second request is refused.
    expect((await getCustomer(sellerId, customer._id.toString())).customer).toMatchObject({ name: DELETED_CUSTOMER_NAME, phone: null, addresses: [] });
    const again = await callRoute(anonymizeRoute, makeRequest(`/api/customers/${customer._id}/anonymize`, { cookie, body: { confirm: true } }), { id: customer._id.toString() });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("ALREADY_DELETED");
  });

  it("leaves other customers and other sellers untouched", async () => {
    const { sellerId, actor } = await setupSeller();
    const { sellerId: otherSeller, cookie: otherCookie } = await setupSeller();
    const { customer } = await richCustomer(sellerId);
    const neighbour = await orderFor(sellerId, { name: "Bilal Neighbour", phone: uniquePhone() }, "delivered", "Flat 3 Neighbour Road");
    const sameNameElsewhere = await richCustomer(otherSeller);

    // Another seller can't reach it (404, nothing changed).
    const denied = await callRoute(anonymizeRoute, makeRequest(`/api/customers/${customer._id}/anonymize`, { cookie: otherCookie, body: { confirm: true } }), { id: customer._id.toString() });
    expect(denied.status).toBe(404);
    expect((await Customer.findById(customer._id).lean())!.name).toBe(NAME);

    const otherBefore = await dumpSeller(otherSeller);
    await anonymizeCustomer(sellerId, customer._id.toString(), actor);

    const n = (await Order.findById(neighbour.id).lean())!;
    expect(n.customerSnapshot.name).toBe("Bilal Neighbour");
    expect(JSON.stringify(await Order.findById(neighbour.id).lean())).not.toContain("Removed");
    const neighbourCustomer = (await Customer.findOne({ sellerId, name: "Bilal Neighbour" }).lean())!;
    expect(neighbourCustomer.anonymizedAt).toBeNull();
    expect(neighbourCustomer.addresses).toHaveLength(1);

    expect(await dumpSeller(otherSeller)).toBe(otherBefore);
    expect((await Customer.findById(sameNameElsewhere.customer._id).lean())!.name).toBe(NAME);
  });

  it("refuses while an order is in progress and needs an explicit confirm", async () => {
    const { sellerId, cookie } = await setupSeller();
    await orderFor(sellerId, { name: NAME, phone: uniquePhone() }, "pending");
    const customer = (await Customer.findOne({ sellerId }).lean())!;

    const noConfirm = await callRoute(anonymizeRoute, makeRequest(`/api/customers/${customer._id}/anonymize`, { cookie, body: {} }), { id: customer._id.toString() });
    expect(noConfirm.status).toBe(400);

    const busy = await callRoute(anonymizeRoute, makeRequest(`/api/customers/${customer._id}/anonymize`, { cookie, body: { confirm: true } }), { id: customer._id.toString() });
    expect(busy.status).toBe(409);
    expect(busy.body.code).toBe("ORDERS_IN_PROGRESS");
    expect((await Customer.findById(customer._id).lean())!.name).toBe(NAME);
    expect(await Notification.countDocuments({ sellerId, body: "Customer data deleted" })).toBe(0);
  });
});
