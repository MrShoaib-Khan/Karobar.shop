import { describe, expect, it } from "vitest";

import { POST as impersonate } from "@/app/(backend)/api/admin/impersonate/route";
import { POST as stop } from "@/app/(backend)/api/admin/impersonate/stop/route";
import { GET as me } from "@/app/(backend)/api/me/route";
import { ok, withApi } from "@/lib/api";
import { appendAudit, auditEntry } from "@/lib/audit";
import { IMPERSONATION_TTL_SECONDS, requireAdmin, requireSeller, verifySession } from "@/lib/auth";
import { AdminAuditLog } from "@/models/AdminAuditLog";
import { Order } from "@/models/Order";
import { callRoute, createTestAdmin, createTestSeller, impersonationCookie, makeRequest } from "@/test/helpers";

// Minimal routes built on the guards, like later phases will write.
const adminOnly = withApi(async (req) => ok({ adminId: (await requireAdmin(req)).adminId.toString() }));
const sellerOnly = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  return ok({ sellerId: sellerId.toString(), actor });
});

async function startAs(adminCookie: string, sellerId: string) {
  return callRoute(impersonate, makeRequest("/api/admin/impersonate", { body: { sellerId }, cookie: adminCookie }));
}

describe("impersonation", () => {
  it("admin starts and stops impersonating a seller", async () => {
    const admin = await createTestAdmin({ fullName: "Founder" });
    const seller = await createTestSeller({ businessName: "Zara Crafts" });

    const started = await startAs(admin.cookie, seller.user._id.toString());
    expect(started.status).toBe(200);
    expect(started.body.data.seller.businessName).toBe("Zara Crafts");
    const impCookie = started.sessionCookie!;
    expect(started.headers.getSetCookie().join(";")).toContain(`Max-Age=${IMPERSONATION_TTL_SECONDS}`);

    const session = await verifySession(impCookie.split("=")[1]);
    expect(session).toMatchObject({ userId: seller.user._id.toString(), role: "seller", impersonatorId: admin.user._id.toString() });
    expect(session!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(IMPERSONATION_TTL_SECONDS * 1000 + 1000);

    const meRes = await callRoute(me, makeRequest("/api/me", { cookie: impCookie }));
    expect(meRes.body.data.user.id).toBe(seller.user._id.toString());
    expect(meRes.body.data.impersonating).toEqual({ adminId: admin.user._id.toString(), adminName: "Founder" });

    const sellerRes = await callRoute(sellerOnly, makeRequest("/x", { cookie: impCookie }));
    expect(sellerRes.status).toBe(200);
    expect(sellerRes.body.data.sellerId).toBe(seller.user._id.toString());

    const stopped = await callRoute(stop, makeRequest("/api/admin/impersonate/stop", { method: "POST", cookie: impCookie }));
    expect(stopped.status).toBe(200);
    const back = await verifySession(stopped.sessionCookie!.split("=")[1]);
    expect(back).toMatchObject({ userId: admin.user._id.toString(), role: "admin", impersonatorId: null });

    const logs = await AdminAuditLog.find({ adminId: admin.user._id }).sort({ at: 1 }).lean();
    expect(logs.map((l) => l.action)).toEqual(["impersonation.start", "impersonation.stop"]);
    expect(logs[0].targetSellerId?.toString()).toBe(seller.user._id.toString());
  });

  it("stop without impersonation → 400", async () => {
    const admin = await createTestAdmin();
    const res = await callRoute(stop, makeRequest("/api/admin/impersonate/stop", { method: "POST", cookie: admin.cookie }));
    expect(res.status).toBe(400);
  });

  it("sellers cannot call admin routes", async () => {
    const seller = await createTestSeller();
    const other = await createTestSeller();
    expect((await callRoute(adminOnly, makeRequest("/x", { cookie: seller.cookie }))).status).toBe(403);
    expect((await startAs(seller.cookie, other.user._id.toString())).status).toBe(403);
    expect((await callRoute(adminOnly, makeRequest("/x"))).status).toBe(401);
  });

  it("a forged impersonation token for a non-admin is rejected", async () => {
    const seller = await createTestSeller();
    const victim = await createTestSeller();
    const forged = await impersonationCookie(seller.user._id.toString(), victim.user._id.toString());
    expect((await callRoute(sellerOnly, makeRequest("/x", { cookie: forged }))).status).toBe(401);
    expect((await callRoute(adminOnly, makeRequest("/x", { cookie: forged }))).status).toBe(403);
  });

  it("admins cannot impersonate admins; unknown sellers → 404", async () => {
    const admin = await createTestAdmin();
    const admin2 = await createTestAdmin();
    expect((await startAs(admin.cookie, admin2.user._id.toString())).status).toBe(403);
    expect((await startAs(admin.cookie, "507f1f77bcf86cd799439011")).status).toBe(404);
    expect((await startAs(admin.cookie, "bad-id")).status).toBe(404);
  });

  it("plain admins are not sellers", async () => {
    const admin = await createTestAdmin();
    expect((await callRoute(sellerOnly, makeRequest("/x", { cookie: admin.cookie }))).status).toBe(403);
  });

  it("admin APIs still work while impersonating", async () => {
    const admin = await createTestAdmin();
    const seller = await createTestSeller();
    const seller2 = await createTestSeller();
    const impCookie = (await startAs(admin.cookie, seller.user._id.toString())).sessionCookie!;

    const res = await callRoute(adminOnly, makeRequest("/x", { cookie: impCookie }));
    expect(res.status).toBe(200);
    expect(res.body.data.adminId).toBe(admin.user._id.toString());

    // switch directly to another seller
    const switched = await startAs(impCookie, seller2.user._id.toString());
    expect(switched.status).toBe(200);
    const session = await verifySession(switched.sessionCookie!.split("=")[1]);
    expect(session).toMatchObject({ userId: seller2.user._id.toString(), impersonatorId: admin.user._id.toString() });
  });

  it("audit entries record the admin as actor while impersonating", async () => {
    const admin = await createTestAdmin({ fullName: "Founder" });
    const seller = await createTestSeller();
    const impCookie = (await startAs(admin.cookie, seller.user._id.toString())).sessionCookie!;

    const ctx = await requireSeller(makeRequest("/x", { cookie: impCookie }));
    expect(ctx.sellerId.toString()).toBe(seller.user._id.toString());
    expect(ctx.actor).toMatchObject({ type: "admin", id: admin.user._id.toString(), name: "Founder" });

    const order = await Order.create({
      sellerId: ctx.sellerId,
      orderNumber: "KRB-1001",
      customerId: seller.user._id,
      customerSnapshot: { name: "Ali" },
      items: [{ productId: seller.user._id, name: "Item", unitPrice: 100, quantity: 1, lineTotal: 100 }],
      subtotal: 100,
      total: 100,
      shippingAddress: { line1: "Street 1", city: "Lahore" },
      publicToken: "tok-1",
      createdBy: ctx.actor,
    });
    await appendAudit(Order, { _id: order._id, sellerId: ctx.sellerId }, auditEntry(ctx.actor, "order.note_added"));
    const saved = await Order.findById(order._id).lean();
    expect(saved?.auditLog[0].actor.type).toBe("admin");
    expect(saved?.auditLog[0].actor.id?.toString()).toBe(admin.user._id.toString());
    expect(saved?.createdBy.type).toBe("admin");

    const own = await requireSeller(makeRequest("/x", { cookie: seller.cookie }));
    expect(own.actor).toMatchObject({ type: "seller", id: seller.user._id.toString() });
  });
});
