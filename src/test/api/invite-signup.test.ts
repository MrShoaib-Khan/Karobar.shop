import { describe, expect, it } from "vitest";

import { GET as previewInvite } from "@/app/(backend)/api/auth/invites/[token]/route";
import { POST as requestOtp } from "@/app/(backend)/api/auth/otp/request/route";
import { POST as verifyOtp } from "@/app/(backend)/api/auth/otp/verify/route";
import { hashToken, randomToken } from "@/lib/crypto";
import AdminAuditLog from "@/models/AdminAuditLog";
import Invite, { type IInvite } from "@/models/Invite";
import PricingPlan, { FREE_PLAN_TERMS } from "@/models/PricingPlan";
import User from "@/models/User";
import { callRoute, createTestAdmin, makeRequest } from "@/test/helpers";

let seq = 0;
const nextPhone = () => `0345${String(7000000 + ++seq)}`;
const ip = () => ({ "x-forwarded-for": `10.2.0.${++seq % 250}` });

async function makeInvite(overrides: Partial<IInvite> = {}) {
  const admin = await createTestAdmin();
  const token = randomToken();
  const invite = await Invite.create({
    businessName: "Noor Jewellers",
    fullName: "Noor Fatima",
    email: `noor${++seq}@example.com`,
    phone: "+923451112233",
    tokenHash: hashToken(token),
    invitedBy: admin.user._id,
    plan: FREE_PLAN_TERMS,
    ...overrides,
  });
  return { token, invite, admin };
}

async function signUpWith(inviteToken: string, phone = nextPhone()) {
  const asked = await callRoute(requestOtp, makeRequest("/api/auth/otp/request", { body: { phone, purpose: "signup" }, headers: ip() }));
  expect(asked.status).toBe(200);
  return callRoute(
    verifyOtp,
    makeRequest("/api/auth/otp/verify", {
      body: { purpose: "signup", phone, code: asked.body.data.devCode, fullName: "Noor Fatima", businessName: "Noor Jewellers", inviteToken },
      headers: ip(),
    })
  );
}

const preview = (token: string) => callRoute(previewInvite, makeRequest(`/api/auth/invites/${token}`, { headers: ip() }), { token });

describe("invite sign-up", () => {
  it("previews a pending invite for pre-filling (no plan amounts)", async () => {
    const { token, invite } = await makeInvite();
    const res = await preview(token);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ businessName: "Noor Jewellers", fullName: "Noor Fatima", email: invite.email, phone: "+923451112233", planType: "free" });
    expect(res.body.data.commissionPercent).toBeUndefined();
    expect((await preview("not-a-real-token-123")).status).toBe(404);
  });

  it("free plan: creates the seller, a free PricingPlan, accepts the invite and logs it", async () => {
    const { token, invite, admin } = await makeInvite();
    const res = await signUpWith(token);
    expect(res.status).toBe(201);
    const sellerId = res.body.data.user.id;

    const plan = await PricingPlan.findOne({ sellerId }).lean();
    expect(plan).toMatchObject({ planType: "free", commissionPercent: 0, monthlyFee: 0, isActive: true });
    expect(plan?.createdBy?.toString()).toBe(admin.user._id.toString());

    const updated = await Invite.findById(invite._id).lean();
    expect(updated).toMatchObject({ status: "accepted" });
    expect(updated?.acceptedUserId?.toString()).toBe(sellerId);
    expect((await User.findById(sellerId).lean())?.inviteId?.toString()).toBe(invite._id.toString());

    const log = await AdminAuditLog.findOne({ action: "invite.accept", targetSellerId: sellerId }).lean();
    expect(log?.adminId.toString()).toBe(admin.user._id.toString());
  });

  it("custom plan: copies the plan snapshot into the seller's PricingPlan", async () => {
    const terms = { planType: "custom" as const, commissionPercent: 2.5, monthlyFee: 3000, aiFeePerOrder: 15, shippingMarkupPercent: 10, freeOrdersPerMonth: 50, notes: "Launch deal" };
    const { token } = await makeInvite({ plan: terms });
    const res = await signUpWith(token);
    expect(res.status).toBe(201);
    const plan = await PricingPlan.findOne({ sellerId: res.body.data.user.id }).lean();
    expect(plan).toMatchObject(terms);
  });

  it("rejects reuse of an accepted invite", async () => {
    const { token } = await makeInvite();
    expect((await signUpWith(token)).status).toBe(201);
    const again = await signUpWith(token);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("INVITE_USED");
    expect((await preview(token)).status).toBe(409);
  });

  it("rejects expired and revoked invites, and creates nothing", async () => {
    const expired = await makeInvite({ expiresAt: new Date(Date.now() - 60_000) });
    const res = await signUpWith(expired.token);
    expect(res.status).toBe(410);
    expect(res.body.code).toBe("INVITE_EXPIRED");

    const revoked = await makeInvite({ status: "revoked", revokedAt: new Date() });
    const res2 = await signUpWith(revoked.token);
    expect(res2.status).toBe(410);
    expect(res2.body.code).toBe("INVITE_REVOKED");

    expect((await preview(expired.token)).body.code).toBe("INVITE_EXPIRED");
    expect(await PricingPlan.countDocuments({ sellerId: { $in: [res.body.data?.user?.id, res2.body.data?.user?.id].filter(Boolean) } })).toBe(0);
  });

  it("an invalid token blocks sign-up instead of silently ignoring it", async () => {
    const res = await signUpWith("x".repeat(40));
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("INVITE_INVALID");
  });
});
