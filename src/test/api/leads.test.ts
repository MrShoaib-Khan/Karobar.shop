/** Admin → Leads: website enquiries listed for admins, invited from, and converted on sign-up. */
import { describe, expect, it } from "vitest";

import { GET as leadGet, PATCH as leadPatch } from "@/app/(backend)/api/admin/leads/[id]/route";
import { GET as leadsGet } from "@/app/(backend)/api/admin/leads/route";
import { POST as invitesPost } from "@/app/(backend)/api/admin/invites/route";
import { POST as requestOtp } from "@/app/(backend)/api/auth/otp/request/route";
import { POST as verifyOtp } from "@/app/(backend)/api/auth/otp/verify/route";
import { POST as contactPost } from "@/app/(backend)/api/contact/route";
import AdminAuditLog from "@/models/AdminAuditLog";
import Invite from "@/models/Invite";
import { Lead } from "@/models/Lead";
import { Notification } from "@/models/Notification";
import { callRoute, createTestAdmin, createTestSeller, makeRequest } from "@/test/helpers";

let seq = 0;
const ip = () => ({ "x-forwarded-for": `10.9.0.${++seq % 250}` });

async function submitLead(name: string, phone: string, extra: Record<string, unknown> = {}) {
  const res = await callRoute(contactPost, makeRequest("/api/contact", { method: "POST", body: { name, phone, businessName: `${name}'s Shop`, city: "Lahore", message: "Pricing?", ...extra }, headers: ip() }));
  expect(res.status).toBe(201);
  return res.body.data.leadId as string;
}

describe("Admin → Leads", () => {
  it("lists leads for admins only, with counts, search and status changes", async () => {
    const admin = await createTestAdmin();
    const seller = await createTestSeller();
    const a = await submitLead("Hina Shah", "0321 5550001");
    await submitLead("Bilal Khan", "0321 5550002");

    const note = await Notification.findOne({ sellerId: admin.user._id, "data.leadId": a }).lean();
    expect(note?.link).toBe("/admin/leads");

    expect((await callRoute(leadsGet, makeRequest("/api/admin/leads", { cookie: seller.cookie }))).status).toBe(403);
    const list = await callRoute(leadsGet, makeRequest("/api/admin/leads?status=new", { cookie: admin.cookie }));
    expect(list.status).toBe(200);
    expect(list.body.data.counts.new).toBeGreaterThanOrEqual(2);
    expect(list.body.data.items[0]).toMatchObject({ name: "Bilal Khan", status: "new", city: "Lahore", invite: null });

    const found = await callRoute(leadsGet, makeRequest("/api/admin/leads?status=all&search=5550001", { cookie: admin.cookie }));
    expect(found.body.data.items.map((l: { id: string }) => l.id)).toEqual([a]);

    const patched = await callRoute(leadPatch, makeRequest(`/api/admin/leads/${a}`, { method: "PATCH", cookie: admin.cookie, body: { status: "lost", note: "Only sells offline" } }), { id: a });
    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({ status: "lost", note: "Only sells offline" });
    expect(await AdminAuditLog.countDocuments({ action: "lead.update", "details.leadId": a })).toBe(1);
    expect((await callRoute(leadPatch, makeRequest(`/api/admin/leads/${a}`, { method: "PATCH", cookie: admin.cookie, body: { status: "maybe" } }), { id: a })).status).toBe(400);
    expect((await callRoute(leadGet, makeRequest("/api/admin/leads/0123456789abcdef01234567", { cookie: admin.cookie }), { id: "0123456789abcdef01234567" })).status).toBe(404);
  });

  it("an invite sent from a lead marks it contacted; signing up from it converts the lead", async () => {
    const admin = await createTestAdmin();
    const leadId = await submitLead("Noor Fatima", "0345 5550003");

    const created = await callRoute(
      invitesPost,
      makeRequest("/api/admin/invites", {
        method: "POST",
        cookie: admin.cookie,
        body: { businessName: "Noor Jewellers", fullName: "Noor Fatima", phone: "0345 5550003", plan: { planType: "free", commissionPercent: 0, monthlyFee: 0, aiFeePerOrder: 0, shippingMarkupPercent: 0, freeOrdersPerMonth: 0 }, send: { sms: false, email: false }, leadId },
      })
    );
    expect(created.status).toBe(201);
    const inviteId = created.body.data.invite.id;
    let lead = await Lead.findById(leadId).lean();
    expect(lead).toMatchObject({ status: "contacted" });
    expect(lead?.inviteId?.toString()).toBe(inviteId);

    const token = new URL(created.body.data.link).searchParams.get("invite")!;
    const phone = "0345 5550003";
    const asked = await callRoute(requestOtp, makeRequest("/api/auth/otp/request", { body: { phone, purpose: "signup" }, headers: ip() }));
    expect(asked.status).toBe(200);
    const signed = await callRoute(
      verifyOtp,
      makeRequest("/api/auth/otp/verify", { body: { purpose: "signup", phone, code: asked.body.data.devCode, fullName: "Noor Fatima", businessName: "Noor Jewellers", inviteToken: token }, headers: ip() })
    );
    expect(signed.status).toBe(201);
    expect((await Invite.findById(inviteId).lean())?.status).toBe("accepted");
    lead = await Lead.findById(leadId).lean();
    expect(lead).toMatchObject({ status: "converted" });
    expect(lead?.sellerId?.toString()).toBe(signed.body.data.user.id);

    const view = await callRoute(leadGet, makeRequest(`/api/admin/leads/${leadId}`, { cookie: admin.cookie }), { id: leadId });
    expect(view.body.data).toMatchObject({ status: "converted", invite: { id: inviteId, status: "accepted" } });
  });
});
