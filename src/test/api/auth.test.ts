import { describe, expect, it } from "vitest";

import { POST as login } from "@/app/(backend)/api/auth/login/route";
import { POST as logout } from "@/app/(backend)/api/auth/logout/route";
import { POST as register } from "@/app/(backend)/api/auth/register/route";
import { GET as me } from "@/app/(backend)/api/me/route";
import { verifySession } from "@/lib/auth";
import User from "@/models/User";
import { POST as requestOtp } from "@/app/(backend)/api/auth/otp/request/route";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

async function signupCode(phone: string, ip = "10.0.0.1") {
  const res = await callRoute(requestOtp, makeRequest("/api/auth/otp/request", { body: { phone, purpose: "signup" }, headers: { "x-forwarded-for": ip } }));
  expect(res.status).toBe(200);
  return res.body.data.devCode as string;
}

const newSeller = {
  fullName: "Ayesha Khan",
  email: "Ayesha@Example.com",
  phoneNumber: "0300 1234567",
  businessName: "Ayesha Boutique",
  password: "Secret123",
};

describe("auth routes", () => {
  it("registers a seller (with a sign-up code), normalizes phone/email and sets the session cookie", async () => {
    const code = await signupCode(newSeller.phoneNumber);
    const { status, body, sessionCookie } = await callRoute(register, makeRequest("/api/auth/register", { body: { ...newSeller, code } }));
    expect(status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.user).toMatchObject({ email: "ayesha@example.com", phoneNumber: "+923001234567", role: "seller", phoneVerified: true });
    expect(body.data.redirectTo).toBe("/dashboard/onboarding");
    expect(body.data.user.password).toBeUndefined();
    expect(sessionCookie).toMatch(/^auth_token=.+/);

    const session = await verifySession(sessionCookie!.split("=")[1]);
    expect(session).toMatchObject({ role: "seller", impersonatorId: null, userId: body.data.user.id });

    const stored = await User.findOne({ email: "ayesha@example.com" }).select("+password").lean();
    expect(stored?.password).not.toBe(newSeller.password);
  });

  it("rejects duplicates with 409 and bad input with 400", async () => {
    const dup = await callRoute(register, makeRequest("/api/auth/register", { body: { ...newSeller, email: "other@example.com", phoneNumber: "+923001234567", code: "123456" } }));
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("PHONE_ALREADY_EXISTS");

    const bad = await callRoute(register, makeRequest("/api/auth/register", { body: { ...newSeller, phoneNumber: "123", password: "weak", code: "12" } }));
    expect(bad.status).toBe(400);
    expect(bad.body.errors.phone).toBeDefined();
    expect(bad.body.errors.password).toBeDefined();
    expect(bad.body.errors.code).toBeDefined();
  });

  it("logs in by email (case-insensitive)", async () => {
    const { user, password } = await createTestSeller({ email: "login@example.com" });
    const { status, body, sessionCookie } = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: "LOGIN@example.com", password } }));
    expect(status).toBe(200);
    expect(body.data.user.id).toBe(user._id.toString());
    const session = await verifySession(sessionCookie!.split("=")[1]);
    expect(session?.role).toBe("seller");
  });

  it("logs in by local and E.164 phone numbers", async () => {
    const { user, password } = await createTestSeller({ phoneNumber: "+923331112233" });
    for (const emailOrPhone of ["03331112233", "+923331112233", "0333-111 2233", "923331112233"]) {
      const { status, body } = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone, password } }));
      expect(status, emailOrPhone).toBe(200);
      expect(body.data.user.id).toBe(user._id.toString());
    }
  });

  it("rejects a wrong password and unknown users with the same 401", async () => {
    const { user } = await createTestSeller();
    const wrong = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: user.email, password: "Wrong1234" } }));
    const unknown = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: "nobody@example.com", password: "Wrong1234" } }));
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
    expect(wrong.sessionCookie).toBeNull();
  });

  it("/api/me returns the user with a cookie and 401 without", async () => {
    const { user, cookie } = await createTestSeller({ businessProfile: { city: "Lahore" } as never });
    const authed = await callRoute(me, makeRequest("/api/me", { cookie }));
    expect(authed.status).toBe(200);
    expect(authed.body.data.user).toMatchObject({ id: user._id.toString(), businessName: user.businessName });
    expect(authed.body.data.user.businessProfile.city).toBe("Lahore");
    expect(authed.body.data.impersonating).toBeNull();

    expect((await callRoute(me, makeRequest("/api/me"))).status).toBe(401);
    expect((await callRoute(me, makeRequest("/api/me", { cookie: "auth_token=garbage" }))).status).toBe(401);
  });

  it("rejects tokens for deactivated users", async () => {
    const { user, cookie } = await createTestSeller();
    await User.updateOne({ _id: user._id }, { isActive: false });
    expect((await callRoute(me, makeRequest("/api/me", { cookie }))).status).toBe(401);
  });

  it("logout clears the cookie", async () => {
    const { cookie } = await createTestSeller();
    const { status, sessionCookie, headers } = await callRoute(logout, makeRequest("/api/auth/logout", { method: "POST", cookie }));
    expect(status).toBe(200);
    expect(sessionCookie).toBe("auth_token=");
    expect(headers.getSetCookie().join(";")).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });
});
