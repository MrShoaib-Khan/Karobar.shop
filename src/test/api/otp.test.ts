import { afterEach, describe, expect, it, vi } from "vitest";

import { POST as login } from "@/app/(backend)/api/auth/login/route";
import { POST as requestOtp } from "@/app/(backend)/api/auth/otp/request/route";
import { POST as verifyOtp } from "@/app/(backend)/api/auth/otp/verify/route";
import { verifySession } from "@/lib/auth";
import { clearSmsOutbox, smsOutbox } from "@/lib/sms";
import Otp from "@/models/Otp";
import User from "@/models/User";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

let ipSeq = 0;
/** A fresh client IP per call site, so per-IP limits don't leak between tests. */
const newIp = () => `10.1.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

function ask(phone: string, purpose: string, ip = newIp(), cookie?: string) {
  return callRoute(requestOtp, makeRequest("/api/auth/otp/request", { body: { phone, purpose }, headers: { "x-forwarded-for": ip }, cookie }));
}

function verify(body: Record<string, unknown>, ip = newIp()) {
  return callRoute(verifyOtp, makeRequest("/api/auth/otp/verify", { body, headers: { "x-forwarded-for": ip } }));
}

const signupDetails = { fullName: "Bilal Ahmed", businessName: "Bilal Shoes" };

afterEach(() => {
  vi.unstubAllEnvs();
  clearSmsOutbox();
});

describe("OTP request", () => {
  it("sends a 6-digit code by SMS, stores only a hash and returns devCode outside production", async () => {
    const res = await ask("0321 5550001", "signup");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ phone: "+923215550001", purpose: "signup", expiresInSeconds: 300 });
    expect(res.body.data.devCode).toMatch(/^\d{6}$/);
    expect(new Date(res.body.data.expiresAt).getTime()).toBeGreaterThan(Date.now() + 290_000);

    const sms = smsOutbox().at(-1);
    expect(sms?.to).toBe("+923215550001");
    expect(sms?.text).toContain(res.body.data.devCode);

    const stored = await Otp.findOne({ phone: "+923215550001" }).lean();
    expect(stored?.codeHash).toBeDefined();
    expect(stored?.codeHash).not.toContain(res.body.data.devCode);
  });

  it("never returns devCode in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SMS_PROVIDER", "console");
    const res = await ask("03215550002", "signup");
    expect(res.status).toBe(200);
    expect(res.body.data.devCode).toBeUndefined();
    expect(smsOutbox().at(-1)?.to).toBe("+923215550002");
  });

  it("fails with NOT_CONFIGURED in production when no SMS provider is set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SMS_PROVIDER", "");
    const res = await ask("03215550003", "signup");
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("NOT_CONFIGURED");
    expect(await Otp.countDocuments({ phone: "+923215550003" })).toBe(0);
  });

  it("accepts 03xx and +92 formats and rejects invalid numbers and purposes", async () => {
    expect((await ask("+92 321 5550004", "signup")).body.data.phone).toBe("+923215550004");
    const bad = await ask("12345", "signup");
    expect(bad.status).toBe(400);
    expect(bad.body.errors.phone).toBeDefined();
    expect((await ask("03215550005", "hack")).status).toBe(400);
  });

  it("checks the purpose: login needs an account, signup needs a free number, verify_phone needs a session", async () => {
    const { user, cookie } = await createTestSeller({ phoneNumber: "+923215550006" });
    const unknown = await ask("03215550007", "login");
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe("ACCOUNT_NOT_FOUND");

    const taken = await ask(user.phoneNumber, "signup");
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe("PHONE_ALREADY_EXISTS");

    expect((await ask("03215550008", "verify_phone")).status).toBe(401);
    expect((await ask("03215550008", "verify_phone", newIp(), cookie)).status).toBe(200);
  });

  it("rate-limits per phone (3 per 10 minutes) and per IP", async () => {
    for (let i = 0; i < 3; i++) expect((await ask("03215550009", "signup")).status).toBe(200);
    const limited = await ask("03215550009", "signup");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();

    const ip = newIp();
    for (let i = 0; i < 10; i++) expect((await ask(`0321555010${i}`, "signup", ip)).status).toBe(200);
    expect((await ask("03215550200", "signup", ip)).status).toBe(429);
  });

  it("a new code replaces the previous one", async () => {
    const first = await ask("03215550011", "signup");
    const second = await ask("03215550011", "signup");
    expect(await Otp.countDocuments({ phone: "+923215550011" })).toBe(1);
    if (first.body.data.devCode !== second.body.data.devCode) {
      const res = await verify({ purpose: "signup", phone: "03215550011", code: first.body.data.devCode, ...signupDetails });
      expect(res.status).toBe(400);
    }
    const ok = await verify({ purpose: "signup", phone: "03215550011", code: second.body.data.devCode, ...signupDetails });
    expect(ok.status).toBe(201);
  });
});

describe("OTP verify", () => {
  it("signs up by OTP without email or password: phoneVerified, session cookie, onboarding redirect", async () => {
    const { body } = await ask("03215550012", "signup");
    const res = await verify({ purpose: "signup", phone: "+923215550012", code: body.data.devCode, ...signupDetails, email: "", password: "" });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ phoneNumber: "+923215550012", phoneVerified: true, email: null, businessName: "Bilal Shoes", role: "seller" });
    expect(res.body.data.redirectTo).toBe("/dashboard/onboarding");
    const session = await verifySession(res.sessionCookie!.split("=")[1]);
    expect(session?.userId).toBe(res.body.data.user.id);

    const stored = await User.findById(res.body.data.user.id).select("+password").lean();
    expect(stored?.password).toBeUndefined();
    expect(stored?.onboarding.completed).toBe(false);

    // A used code can't be used again.
    const again = await verify({ purpose: "signup", phone: "+923215550012", code: body.data.devCode, ...signupDetails });
    expect(again.status).toBe(409);
  });

  it("signs up with optional email + password, which then work for email login", async () => {
    const { body } = await ask("03215550013", "signup");
    const res = await verify({ purpose: "signup", phone: "03215550013", code: body.data.devCode, ...signupDetails, email: "Bilal@Example.com", password: "Secret123" });
    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe("bilal@example.com");

    const byEmail = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: "bilal@example.com", password: "Secret123" } }));
    expect(byEmail.status).toBe(200);
    expect(byEmail.body.data.redirectTo).toBe("/dashboard/onboarding");
  });

  it("rejects a sign-up whose email is already used, without burning the code", async () => {
    await createTestSeller({ email: "taken@example.com" });
    const { body } = await ask("03215550014", "signup");
    const res = await verify({ purpose: "signup", phone: "03215550014", code: body.data.devCode, ...signupDetails, email: "taken@example.com" });
    expect(res.status).toBe(409);
    expect(res.body.errors.email).toBeDefined();
    const retry = await verify({ purpose: "signup", phone: "03215550014", code: body.data.devCode, ...signupDetails });
    expect(retry.status).toBe(201);
  });

  it("logs in by OTP and marks the phone verified", async () => {
    const { user } = await createTestSeller({ phoneNumber: "+923215550015", onboarding: { step: "done", completed: true } as never });
    const { body } = await ask("0321-555-0015", "login");
    const res = await verify({ purpose: "login", phone: "03215550015", code: body.data.devCode });
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(user._id.toString());
    expect(res.body.data.redirectTo).toBe("/dashboard");
    expect(res.sessionCookie).toMatch(/^auth_token=.+/);
    expect((await User.findById(user._id).lean())?.phoneVerified).toBe(true);
  });

  it("rejects wrong codes with tries left, then locks after 5 attempts", async () => {
    await createTestSeller({ phoneNumber: "+923215550016" });
    const { body } = await ask("03215550016", "login");
    const wrong = body.data.devCode === "000000" ? "111111" : "000000";

    const first = await verify({ purpose: "login", phone: "03215550016", code: wrong });
    expect(first.status).toBe(400);
    expect(first.body.code).toBe("OTP_INVALID");
    expect(first.body.message).toContain("4 tries left");

    for (let i = 0; i < 3; i++) expect((await verify({ purpose: "login", phone: "03215550016", code: wrong })).status).toBe(400);
    const fifth = await verify({ purpose: "login", phone: "03215550016", code: wrong });
    expect(fifth.status).toBe(429);
    expect(fifth.body.code).toBe("OTP_TOO_MANY_ATTEMPTS");

    // Even the right code no longer works.
    const right = await verify({ purpose: "login", phone: "03215550016", code: body.data.devCode });
    expect(right.status).toBe(429);
    expect(right.sessionCookie).toBeNull();
  });

  it("rejects expired codes", async () => {
    await createTestSeller({ phoneNumber: "+923215550017" });
    const { body } = await ask("03215550017", "login");
    await Otp.updateMany({ phone: "+923215550017" }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await verify({ purpose: "login", phone: "03215550017", code: body.data.devCode });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("OTP_EXPIRED");
  });

  it("a code for one purpose can't be used for another", async () => {
    await createTestSeller({ phoneNumber: "+923215550018" });
    const { body } = await ask("03215550018", "login");
    const res = await verify({ purpose: "signup", phone: "03215550018", code: body.data.devCode, ...signupDetails });
    expect(res.status).toBe(409); // number already registered
    const otherPhone = await verify({ purpose: "login", phone: "03215550019", code: body.data.devCode });
    expect(otherPhone.status).toBe(404);
  });

  it("refuses OTP login for accounts marked for deletion", async () => {
    const { user } = await createTestSeller({ phoneNumber: "+923215550020" });
    await User.updateOne({ _id: user._id }, { isActive: false, deletionRequestedAt: new Date() });
    const res = await ask("03215550020", "login");
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/deletion/);
  });

  it("email login tells phone-only accounts to use a code", async () => {
    const { body } = await ask("03215550021", "signup");
    await verify({ purpose: "signup", phone: "03215550021", code: body.data.devCode, ...signupDetails, email: "nopass@example.com" });
    const res = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: "nopass@example.com", password: "Whatever1" } }));
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/code/);
  });
});
