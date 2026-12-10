import { describe, expect, it } from "vitest";

import * as customerBlock from "@/app/(backend)/api/customers/[id]/block/route";
import * as customerOne from "@/app/(backend)/api/customers/[id]/route";
import * as customerLookup from "@/app/(backend)/api/customers/lookup/route";
import * as customers from "@/app/(backend)/api/customers/route";
import * as orderAudit from "@/app/(backend)/api/orders/[id]/audit/route";
import * as orderCancel from "@/app/(backend)/api/orders/[id]/cancel/route";
import * as orderNotes from "@/app/(backend)/api/orders/[id]/notes/route";
import * as orderOne from "@/app/(backend)/api/orders/[id]/route";
import * as orderStatus from "@/app/(backend)/api/orders/[id]/status/route";
import * as orderExport from "@/app/(backend)/api/orders/export/route";
import * as orders from "@/app/(backend)/api/orders/route";
import { makeProduct } from "@/services/orders/test-fixtures";
import { callRoute, createTestAdmin, createTestSeller, impersonationCookie, makeRequest } from "@/test/helpers";

async function sellerWithOrder() {
  const seller = await createTestSeller();
  const product = await makeProduct(seller.user._id, { name: "Khaddar shawl", price: 2500, stockQuantity: 5 });
  const res = await callRoute(
    orders.POST,
    makeRequest("/api/orders", {
      cookie: seller.cookie,
      body: {
        customer: { name: "Rabia Aslam", phone: "0321 7654321" },
        items: [{ productId: product._id.toString(), quantity: 2 }],
        shippingAddress: { line1: "House 1, Street 9", city: "Faisalabad" },
        shippingFee: 200,
      },
    })
  );
  expect(res.status).toBe(201);
  return { seller, product, order: res.body.data };
}

describe("orders API", () => {
  it("creates a manual order and returns a clean payload", async () => {
    const { order } = await sellerWithOrder();
    expect(order).toMatchObject({ orderNumber: "KRB-1001", subtotal: 5000, total: 5200, status: "pending", channel: "manual" });
    expect(typeof order.id).toBe("string");
    expect(JSON.stringify(order)).not.toContain("_id");
    expect(order.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(order.customer.phone).toBe("+923217654321");
  });

  it("validates input with field errors and returns stock errors per line", async () => {
    const { seller, product } = await sellerWithOrder();
    const bad = await callRoute(orders.POST, makeRequest("/api/orders", { cookie: seller.cookie, body: { customer: { name: "", phone: "123" }, items: [], shippingAddress: {} } }));
    expect(bad.status).toBe(400);
    expect(bad.body.errors).toHaveProperty(["customer.phone"]);
    expect(bad.body.errors).toHaveProperty("items");

    const short = await callRoute(
      orders.POST,
      makeRequest("/api/orders", {
        cookie: seller.cookie,
        body: { customer: { name: "Rabia", phone: "03217654321" }, items: [{ productId: product._id.toString(), quantity: 9 }], shippingAddress: { line1: "House 1", city: "Faisalabad" } },
      })
    );
    expect(short.status).toBe(409);
    expect(short.body).toMatchObject({ success: false, code: "OUT_OF_STOCK", errors: { "items.0.quantity": ["Only 3 left"] } });
  });

  it("lists with filters and counts, reads, edits, moves, notes, audits, exports", async () => {
    const { seller, order, product } = await sellerWithOrder();
    const cookie = seller.cookie;
    const params = { id: order.id };

    const list = await callRoute(orders.GET, makeRequest("/api/orders", { cookie, searchParams: { status: "pending", search: "rabia", limit: 5 } }));
    expect(list.status).toBe(200);
    expect(list.body.data).toMatchObject({ total: 1, page: 1, limit: 5, counts: { all: 1, pending: 1 } });
    expect(list.body.data.items[0]).toMatchObject({ id: order.id, orderNumber: "KRB-1001", itemsCount: 2, city: "Faisalabad" });
    const junk = await callRoute(orders.GET, makeRequest("/api/orders", { cookie, searchParams: { status: "nope", page: "x", from: "yesterday" } }));
    expect(junk.status).toBe(200);

    const one = await callRoute(orderOne.GET, makeRequest(`/api/orders/${order.id}`, { cookie }), params);
    expect(one.body.data.allowedTransitions).toEqual(["confirmed", "cancelled"]);

    const edited = await callRoute(
      orderOne.PATCH,
      makeRequest(`/api/orders/${order.id}`, { method: "PATCH", cookie, body: { items: [{ productId: product._id.toString(), quantity: 1 }], discount: 100 } }),
      params
    );
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ subtotal: 2500, discount: 100, total: 2600 });

    const bad = await callRoute(orderStatus.POST, makeRequest(`/api/orders/${order.id}/status`, { cookie, body: { to: "delivered" } }), params);
    expect(bad.status).toBe(409);
    expect(bad.body.code).toBe("INVALID_TRANSITION");
    for (const to of ["confirmed", "processing", "shipped"]) {
      const moved = await callRoute(orderStatus.POST, makeRequest(`/api/orders/${order.id}/status`, { cookie, body: { to } }), params);
      expect(moved.status).toBe(200);
      expect(moved.body.data.status).toBe(to);
    }

    const locked = await callRoute(orderOne.PATCH, makeRequest(`/api/orders/${order.id}`, { method: "PATCH", cookie, body: { discount: 0 } }), params);
    expect(locked.status).toBe(409);
    expect(locked.body).toMatchObject({ code: "ORDER_LOCKED", message: "Order is in transit — no changes possible" });

    const rto = await callRoute(orderCancel.POST, makeRequest(`/api/orders/${order.id}/cancel`, { cookie, body: {} }), params);
    expect(rto.status).toBe(409);
    expect(rto.body).toMatchObject({ code: "RTO_WARNING", message: "This order is with the courier. Cancelling now sends the parcel back to you, and the courier charges for the return." });
    const accepted = await callRoute(orderCancel.POST, makeRequest(`/api/orders/${order.id}/cancel`, { cookie, body: { acceptRto: true, reason: "Refused" } }), params);
    expect(accepted.body.data.status).toBe("return_initiated");

    const note = await callRoute(orderNotes.POST, makeRequest(`/api/orders/${order.id}/notes`, { cookie, body: { text: "Called the customer" } }), params);
    expect(note.status).toBe(201);
    expect(note.body.data).toMatchObject({ text: "Called the customer", by: { type: "seller", id: seller.user._id.toString() } });
    const notes = await callRoute(orderNotes.GET, makeRequest(`/api/orders/${order.id}/notes`, { cookie }), params);
    expect(notes.body.data).toHaveLength(1);
    const emptyNote = await callRoute(orderNotes.POST, makeRequest(`/api/orders/${order.id}/notes`, { cookie, body: { text: "  " } }), params);
    expect(emptyNote.status).toBe(400);

    const auditLog = await callRoute(orderAudit.GET, makeRequest(`/api/orders/${order.id}/audit`, { cookie }), params);
    expect(auditLog.body.data.map((a: { action: string }) => a.action)).toEqual([
      "order.note_added",
      "order.cancelled_after_pickup",
      "order.status_changed",
      "order.status_changed",
      "order.status_changed",
      "order.updated",
      "order.created",
    ]);

    const csv = await callRoute(orderExport.GET, makeRequest("/api/orders/export", { cookie, searchParams: { status: "return_initiated" } }));
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(csv.headers.get("content-disposition")).toMatch(/attachment; filename="orders-/);
    expect(csv.body).toContain("KRB-1001");
    expect(csv.body).toContain("Return initiated");
  });

  it("records an impersonating admin as the actor", async () => {
    const { seller, order } = await sellerWithOrder();
    const admin = await createTestAdmin({ fullName: "Founder" });
    const cookie = await impersonationCookie(admin.user._id.toString(), seller.user._id.toString());
    const res = await callRoute(orderStatus.POST, makeRequest(`/api/orders/${order.id}/status`, { cookie, body: { to: "confirmed" } }), { id: order.id });
    expect(res.body.data.statusHistory.at(-1).by).toEqual({ type: "admin", id: admin.user._id.toString(), name: "Founder" });
  });

  it("isolates sellers on every route (404) and requires a session (401)", async () => {
    const { order } = await sellerWithOrder();
    const intruder = await createTestSeller();
    const cookie = intruder.cookie;
    const params = { id: order.id };
    const calls = [
      callRoute(orderOne.GET, makeRequest(`/api/orders/${order.id}`, { cookie }), params),
      callRoute(orderOne.PATCH, makeRequest(`/api/orders/${order.id}`, { method: "PATCH", cookie, body: { discount: 0 } }), params),
      callRoute(orderStatus.POST, makeRequest(`/api/orders/${order.id}/status`, { cookie, body: { to: "confirmed" } }), params),
      callRoute(orderCancel.POST, makeRequest(`/api/orders/${order.id}/cancel`, { cookie, body: {} }), params),
      callRoute(orderNotes.GET, makeRequest(`/api/orders/${order.id}/notes`, { cookie }), params),
      callRoute(orderNotes.POST, makeRequest(`/api/orders/${order.id}/notes`, { cookie, body: { text: "hi" } }), params),
      callRoute(orderAudit.GET, makeRequest(`/api/orders/${order.id}/audit`, { cookie }), params),
      callRoute(customerOne.GET, makeRequest(`/api/customers/${order.customer.id}`, { cookie }), { id: order.customer.id }),
      callRoute(customerOne.PATCH, makeRequest(`/api/customers/${order.customer.id}`, { method: "PATCH", cookie, body: { name: "Hacker" } }), { id: order.customer.id }),
      callRoute(customerBlock.POST, makeRequest(`/api/customers/${order.customer.id}/block`, { cookie, body: { blocked: true, reason: "x" } }), { id: order.customer.id }),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(404);

    const lists = await Promise.all([
      callRoute(orders.GET, makeRequest("/api/orders", { cookie })),
      callRoute(customers.GET, makeRequest("/api/customers", { cookie })),
      callRoute(customerLookup.GET, makeRequest("/api/customers/lookup", { cookie, searchParams: { phone: "03217654321" } })),
      callRoute(orderExport.GET, makeRequest("/api/orders/export", { cookie })),
    ]);
    expect(lists[0].body.data.total).toBe(0);
    expect(lists[1].body.data.total).toBe(0);
    expect(lists[2].body.data).toBeNull();
    expect(lists[3].body).not.toContain("KRB-1001");

    const anon = await Promise.all([
      callRoute(orders.GET, makeRequest("/api/orders")),
      callRoute(orders.POST, makeRequest("/api/orders", { body: {} })),
      callRoute(orderOne.GET, makeRequest(`/api/orders/${order.id}`), params),
      callRoute(orderExport.GET, makeRequest("/api/orders/export")),
      callRoute(customers.GET, makeRequest("/api/customers")),
    ]);
    for (const res of anon) expect(res.status).toBe(401);

    const admin = await createTestAdmin();
    expect((await callRoute(orders.GET, makeRequest("/api/orders", { cookie: admin.cookie }))).status).toBe(403);
  });
});

describe("customers API", () => {
  it("creates, lists, looks up, edits, blocks and shows order history", async () => {
    const { seller, order } = await sellerWithOrder();
    const cookie = seller.cookie;

    const created = await callRoute(
      customers.POST,
      makeRequest("/api/customers", { cookie, body: { name: "Nadia Hussain", phone: "0333 1234567", email: "", addresses: [{ line1: "Flat 4, Block B", city: "Karachi", province: "" }] } })
    );
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: "Nadia Hussain", phone: "+923331234567", email: null, segment: "new", addresses: [{ line1: "Flat 4, Block B", city: "Karachi" }] });
    const dup = await callRoute(customers.POST, makeRequest("/api/customers", { cookie, body: { name: "Copy", phone: "+923331234567" } }));
    expect(dup.status).toBe(409);
    expect(dup.body.errors.phone).toBeDefined();

    const list = await callRoute(customers.GET, makeRequest("/api/customers", { cookie, searchParams: { search: "rabia" } }));
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0]).toMatchObject({ name: "Rabia Aslam", stats: { ordersCount: 1 }, segment: "new" });
    expect(list.body.data.counts).toMatchObject({ all: 1 });

    const found = await callRoute(customerLookup.GET, makeRequest("/api/customers/lookup", { cookie, searchParams: { phone: "03217654321" } }));
    expect(found.body.data.id).toBe(order.customer.id);
    const badPhone = await callRoute(customerLookup.GET, makeRequest("/api/customers/lookup", { cookie, searchParams: { phone: "12" } }));
    expect(badPhone.status).toBe(400);

    const detail = await callRoute(customerOne.GET, makeRequest(`/api/customers/${order.customer.id}`, { cookie }), { id: order.customer.id });
    expect(detail.body.data.customer.name).toBe("Rabia Aslam");
    expect(detail.body.data.orders.map((o: { id: string }) => o.id)).toEqual([order.id]);

    const edited = await callRoute(
      customerOne.PATCH,
      makeRequest(`/api/customers/${order.customer.id}`, { method: "PATCH", cookie, body: { email: "rabia@example.com", notes: "Wholesale buyer" } }),
      { id: order.customer.id }
    );
    expect(edited.body.data).toMatchObject({ email: "rabia@example.com", notes: "Wholesale buyer" });

    const noReason = await callRoute(customerBlock.POST, makeRequest(`/api/customers/${order.customer.id}/block`, { cookie, body: { blocked: true } }), { id: order.customer.id });
    expect(noReason.status).toBe(400);
    expect(noReason.body.errors.reason).toBeDefined();
    const blocked = await callRoute(customerBlock.POST, makeRequest(`/api/customers/${order.customer.id}/block`, { cookie, body: { blocked: true, reason: "Fake address" } }), {
      id: order.customer.id,
    });
    expect(blocked.body.data).toMatchObject({ isBlocked: true, blockedReason: "Fake address" });

    const refused = await callRoute(
      orders.POST,
      makeRequest("/api/orders", {
        cookie,
        body: { customer: { name: "Rabia", phone: "03217654321" }, items: [{ productId: order.items[0].productId, quantity: 1 }], shippingAddress: { line1: "House 1", city: "Faisalabad" } },
      })
    );
    expect(refused.status).toBe(422);
    expect(refused.body.code).toBe("CUSTOMER_BLOCKED");
  });
});
