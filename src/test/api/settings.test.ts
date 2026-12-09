import { describe, expect, it } from "vitest";

import { GET as getFile } from "@/app/(backend)/api/files/[id]/route";
import { GET as me } from "@/app/(backend)/api/me/route";
import { POST as requestOtp } from "@/app/(backend)/api/auth/otp/request/route";
import { POST as login } from "@/app/(backend)/api/auth/login/route";
import { GET as getOnboarding, PATCH as patchOnboarding } from "@/app/(backend)/api/onboarding/route";
import { GET as getSettings } from "@/app/(backend)/api/settings/route";
import { PATCH as patchAccount } from "@/app/(backend)/api/settings/account/route";
import { POST as requestDeletion } from "@/app/(backend)/api/settings/deletion/route";
import { PUT as putHours } from "@/app/(backend)/api/settings/hours/route";
import { DELETE as deleteLogo, POST as uploadLogo } from "@/app/(backend)/api/settings/logo/route";
import { PATCH as patchOrders } from "@/app/(backend)/api/settings/orders/route";
import { POST as changePassword } from "@/app/(backend)/api/settings/password/route";
import { POST as changePhone } from "@/app/(backend)/api/settings/phone/route";
import { PATCH as patchProfile } from "@/app/(backend)/api/settings/profile/route";
import { getFile as readStoredFile } from "@/lib/storage";
import User from "@/models/User";
import { callRoute, createTestAdmin, createTestSeller, impersonationCookie, makeRequest } from "@/test/helpers";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 1, 2, 3, 4]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);

function logoForm(bytes: Uint8Array<ArrayBuffer>, type: string, name = "logo.png") {
  const form = new FormData();
  form.set("logo", new File([bytes], name, { type }));
  return form;
}

const send = (handler: Parameters<typeof callRoute>[0], url: string, cookie: string, body?: unknown, method = "POST") =>
  callRoute(handler, makeRequest(url, { method, body, cookie, headers: { "x-forwarded-for": `10.3.0.${Math.floor(Math.random() * 250)}` } }));

const WEEK = { open: "09:00", close: "21:00", closed: false };
const fullWeek = (overrides: Record<string, unknown> = {}) => ({
  mon: WEEK, tue: WEEK, wed: WEEK, thu: WEEK, fri: { open: "14:00", close: "22:00", closed: false }, sat: WEEK, sun: { ...WEEK, closed: true },
  ...overrides,
});

describe("onboarding", () => {
  it("moves step by step, blocks skipping ahead and completes after the channel step", async () => {
    const { cookie, user } = await createTestSeller();
    const start = await send(getOnboarding, "/api/onboarding", cookie, undefined, "GET");
    expect(start.body.data.onboarding).toMatchObject({ step: "business", completed: false });

    const locked = await send(patchOnboarding, "/api/onboarding", cookie, { step: "product", action: "skip" }, "PATCH");
    expect(locked.status).toBe(409);
    expect(locked.body.code).toBe("ONBOARDING_STEP_LOCKED");

    const badCategory = await send(patchOnboarding, "/api/onboarding", cookie, { step: "business", businessName: "Hina Bakers", category: "cars" }, "PATCH");
    expect(badCategory.status).toBe(400);
    expect(badCategory.body.errors.category).toBeDefined();

    const s1 = await send(patchOnboarding, "/api/onboarding", cookie, { step: "business", businessName: "Hina Bakers", category: "food_bakery" }, "PATCH");
    expect(s1.status).toBe(200);
    expect(s1.body.data.onboarding.step).toBe("location");
    expect(s1.body.data.profile).toMatchObject({ businessName: "Hina Bakers", category: "food_bakery" });

    const noCity = await send(patchOnboarding, "/api/onboarding", cookie, { step: "location", city: "" }, "PATCH");
    expect(noCity.body.errors.city).toBeDefined();

    const s2 = await send(patchOnboarding, "/api/onboarding", cookie, { step: "location", city: "Multan", province: "Punjab", address: "Hussain Agahi" }, "PATCH");
    expect(s2.body.data.onboarding.step).toBe("product");

    // Editing an earlier step keeps progress.
    const back = await send(patchOnboarding, "/api/onboarding", cookie, { step: "business", businessName: "Hina's Bakery", category: "food_bakery" }, "PATCH");
    expect(back.body.data.onboarding.step).toBe("product");

    const s3 = await send(patchOnboarding, "/api/onboarding", cookie, { step: "product", action: "skip" }, "PATCH");
    expect(s3.body.data.onboarding.step).toBe("channel");
    const s4 = await send(patchOnboarding, "/api/onboarding", cookie, { step: "channel", action: "skip" }, "PATCH");
    expect(s4.body.data.onboarding).toMatchObject({ step: "done", completed: true });
    expect(s4.body.data.onboarding.completedAt).toEqual(expect.any(String));

    const stored = await User.findById(user._id).lean();
    expect(stored?.businessProfile.city).toBe("Multan");
    expect(stored?.businessName).toBe("Hina's Bakery");

    const loggedIn = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: user.email, password: "Password123" } }));
    expect(loggedIn.body.data.redirectTo).toBe("/dashboard");
  });

  it("needs a seller session", async () => {
    expect((await callRoute(getOnboarding, makeRequest("/api/onboarding"))).status).toBe(401);
    const admin = await createTestAdmin();
    expect((await send(getOnboarding, "/api/onboarding", admin.cookie, undefined, "GET")).status).toBe(403);
  });
});

describe("settings", () => {
  it("reads and updates the business profile with validation", async () => {
    const { cookie } = await createTestSeller();
    const res = await send(patchProfile, "/api/settings/profile", cookie, { businessName: "Rang Fabrics", category: "clothing", description: "Unstitched lawn", city: "Faisalabad", province: "Punjab", address: "Kotwali Road", contactPhone: "0301 2223344" }, "PATCH");
    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({ businessName: "Rang Fabrics", category: "clothing", city: "Faisalabad", province: "Punjab", contactPhone: "+923012223344" });

    const bad = await send(patchProfile, "/api/settings/profile", cookie, { businessName: "", province: "Texas", description: "x".repeat(1001) }, "PATCH");
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.errors).sort()).toEqual(["businessName", "description", "province"]);

    const got = await send(getSettings, "/api/settings", cookie, undefined, "GET");
    expect(got.body.data.profile.businessName).toBe("Rang Fabrics");
    expect(got.body.data.account.hasPassword).toBe(true);
    expect(got.body.data._id).toBeUndefined();
  });

  it("saves operating hours and rejects close-before-open", async () => {
    const { cookie, user } = await createTestSeller();
    const okRes = await send(putHours, "/api/settings/hours", cookie, { operatingHours: fullWeek() }, "PUT");
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.operatingHours.fri).toEqual({ open: "14:00", close: "22:00", closed: false });
    expect(okRes.body.data.operatingHours.sun.closed).toBe(true);

    const bad = await send(putHours, "/api/settings/hours", cookie, { operatingHours: fullWeek({ mon: { open: "18:00", close: "10:00", closed: false }, tue: { open: "9am", close: "21:00", closed: false } }) }, "PUT");
    expect(bad.status).toBe(400);
    expect(bad.body.errors["operatingHours.mon.close"]).toBeDefined();
    expect(bad.body.errors["operatingHours.tue.open"]).toBeDefined();
    const missingDay = await send(putHours, "/api/settings/hours", cookie, { operatingHours: { mon: WEEK } }, "PUT");
    expect(missingDay.status).toBe(400);

    expect((await User.findById(user._id).lean())?.businessProfile.operatingHours.mon.open).toBe("09:00");
  });

  it("updates order settings with integer PKR and sane limits", async () => {
    const { cookie } = await createTestSeller();
    const res = await send(patchOrders, "/api/settings/orders", cookie, { confirmSlaHours: 48, codLimit: 75000, autoCancelUnconfirmed: false }, "PATCH");
    expect(res.body.data.orders).toMatchObject({ confirmSlaHours: 48, codLimit: 75000, autoCancelUnconfirmed: false });
    const bad = await send(patchOrders, "/api/settings/orders", cookie, { confirmSlaHours: 0, codLimit: 1500.5 }, "PATCH");
    expect(bad.status).toBe(400);
    expect(bad.body.errors.confirmSlaHours).toBeDefined();
    expect(bad.body.errors.codLimit).toBeDefined();
  });

  it("uploads a logo (served publicly), replaces it, rejects wrong type/size and removes it", async () => {
    const { cookie, user } = await createTestSeller();
    const upload = (form: FormData) => callRoute(uploadLogo, makeRequest("/api/settings/logo", { method: "POST", formData: form, cookie }));

    const first = await upload(logoForm(PNG, "image/png"));
    expect(first.status).toBe(200);
    const firstUrl: string = first.body.data.profile.logoUrl;
    expect(firstUrl).toMatch(/^\/api\/files\/[0-9a-f]{24}$/);
    const firstId = firstUrl.split("/").pop()!;
    const served = await callRoute(getFile, makeRequest(firstUrl), { id: firstId });
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect((await readStoredFile(firstId))?.sellerId).toBe(user._id.toString());

    const second = await upload(logoForm(JPG, "image/jpeg", "logo.jpg"));
    expect(second.status).toBe(200);
    expect(second.body.data.profile.logoUrl).not.toBe(firstUrl);
    expect(await readStoredFile(firstId)).toBeNull(); // old logo cleaned up

    const gif = await upload(logoForm(new Uint8Array([0x47, 0x49, 0x46, 0x38]), "image/gif", "a.gif"));
    expect(gif.status).toBe(400);
    expect(gif.body.code).toBe("INVALID_IMAGE_TYPE");

    const fake = await upload(logoForm(new Uint8Array([1, 2, 3, 4, 5]), "image/png"));
    expect(fake.status).toBe(400);
    expect(fake.body.code).toBe("INVALID_IMAGE_TYPE");

    const big = new Uint8Array(2 * 1024 * 1024 + 1);
    big.set(PNG);
    const tooBig = await upload(logoForm(big, "image/png"));
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.code).toBe("IMAGE_TOO_LARGE");

    const empty = await upload(new FormData());
    expect(empty.status).toBe(400);

    const removed = await send(deleteLogo, "/api/settings/logo", cookie, undefined, "DELETE");
    expect(removed.body.data.profile.logoUrl).toBeNull();
  });

  it("changes the password only with the right current password", async () => {
    const { cookie, user, password } = await createTestSeller();
    const missing = await send(changePassword, "/api/settings/password", cookie, { newPassword: "NewPass123" });
    expect(missing.status).toBe(400);
    expect(missing.body.errors.currentPassword).toBeDefined();

    const wrong = await send(changePassword, "/api/settings/password", cookie, { currentPassword: "Nope12345", newPassword: "NewPass123" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe("WRONG_PASSWORD");

    const weak = await send(changePassword, "/api/settings/password", cookie, { currentPassword: password, newPassword: "short" });
    expect(weak.body.errors.newPassword).toBeDefined();

    const changed = await send(changePassword, "/api/settings/password", cookie, { currentPassword: password, newPassword: "NewPass123" });
    expect(changed.status).toBe(200);
    const relog = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: user.email, password: "NewPass123" } }));
    expect(relog.status).toBe(200);
    const old = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: user.email, password } }));
    expect(old.status).toBe(401);
  });

  it("lets an OTP-only account set its first password without a current one", async () => {
    const { cookie, user } = await createTestSeller();
    await User.updateOne({ _id: user._id }, { $unset: { password: 1 } });
    const res = await send(changePassword, "/api/settings/password", cookie, { newPassword: "FirstPass1" });
    expect(res.status).toBe(200);
    expect((await send(getSettings, "/api/settings", cookie, undefined, "GET")).body.data.account.hasPassword).toBe(true);
  });

  it("updates name and email; a taken email is refused", async () => {
    const other = await createTestSeller({ email: "used@example.com" });
    const { cookie } = await createTestSeller();
    const res = await send(patchAccount, "/api/settings/account", cookie, { fullName: "Sana Malik", email: "Sana@Example.com" }, "PATCH");
    expect(res.body.data.account).toMatchObject({ fullName: "Sana Malik", email: "sana@example.com" });
    const taken = await send(patchAccount, "/api/settings/account", cookie, { email: other.user.email }, "PATCH");
    expect(taken.status).toBe(409);
    expect(taken.body.errors.email).toBeDefined();
    const cleared = await send(patchAccount, "/api/settings/account", cookie, { email: "" }, "PATCH");
    expect(cleared.body.data.account.email).toBeNull();
  });

  it("changes the phone after an OTP to the new number", async () => {
    const { cookie, user } = await createTestSeller();
    const other = await createTestSeller({ phoneNumber: "+923339998877" });
    const taken = await send(requestOtp, "/api/auth/otp/request", cookie, { phone: other.user.phoneNumber, purpose: "verify_phone" });
    expect(taken.status).toBe(409);

    const asked = await send(requestOtp, "/api/auth/otp/request", cookie, { phone: "0333 4445566", purpose: "verify_phone" });
    expect(asked.status).toBe(200);
    const wrong = await send(changePhone, "/api/settings/phone", cookie, { phone: "03334445566", code: asked.body.data.devCode === "000000" ? "111111" : "000000" });
    expect(wrong.status).toBe(400);
    const res = await send(changePhone, "/api/settings/phone", cookie, { phone: "03334445566", code: asked.body.data.devCode });
    expect(res.status).toBe(200);
    expect(res.body.data.account).toMatchObject({ phoneNumber: "+923334445566", phoneVerified: true });
    expect((await User.findById(user._id).lean())?.phoneNumber).toBe("+923334445566");
  });

  it("deletion request marks the account, logs out and blocks the session", async () => {
    const { cookie, user } = await createTestSeller();
    const unconfirmed = await send(requestDeletion, "/api/settings/deletion", cookie, { reason: "Closing shop" });
    expect(unconfirmed.status).toBe(400);

    const res = await send(requestDeletion, "/api/settings/deletion", cookie, { confirm: true, reason: "Closing shop" });
    expect(res.status).toBe(200);
    expect(res.sessionCookie).toBe("auth_token=");
    const stored = await User.findById(user._id).lean();
    expect(stored).toMatchObject({ isActive: false, deletionReason: "Closing shop" });
    expect(stored?.deletionRequestedAt).toBeInstanceOf(Date);

    expect((await callRoute(me, makeRequest("/api/me", { cookie }))).status).toBe(401);
    const relog = await callRoute(login, makeRequest("/api/auth/login", { body: { emailOrPhone: user.email, password: "Password123" } }));
    expect(relog.status).toBe(401);
    expect(relog.body.message).toMatch(/deletion/);
  });

  it("an impersonating admin can't request deletion", async () => {
    const admin = await createTestAdmin();
    const { user } = await createTestSeller();
    const cookie = await impersonationCookie(admin.user._id.toString(), user._id.toString());
    const res = await send(requestDeletion, "/api/settings/deletion", cookie, { confirm: true });
    expect(res.status).toBe(403);
    expect((await User.findById(user._id).lean())?.isActive).toBe(true);
  });

  it("one seller can never read or change another seller's settings", async () => {
    const a = await createTestSeller({ businessName: "Seller A Store" });
    const b = await createTestSeller({ businessName: "Seller B Store" });

    const readA = await send(getSettings, "/api/settings", a.cookie, undefined, "GET");
    expect(readA.body.data.profile.businessName).toBe("Seller A Store");
    const readB = await send(getSettings, "/api/settings", b.cookie, undefined, "GET");
    expect(readB.body.data.profile.businessName).toBe("Seller B Store");

    // Ids smuggled into the body are ignored: only the session decides whose settings change.
    const sneaky = { businessName: "Hacked", sellerId: a.user._id.toString(), _id: a.user._id.toString(), userId: a.user._id.toString() };
    await send(patchProfile, "/api/settings/profile", b.cookie, sneaky, "PATCH");
    await send(patchOrders, "/api/settings/orders", b.cookie, { codLimit: 1, sellerId: a.user._id.toString() }, "PATCH");
    await send(putHours, "/api/settings/hours", b.cookie, { operatingHours: fullWeek(), sellerId: a.user._id.toString() }, "PUT");

    const aAfter = await User.findById(a.user._id).lean();
    expect(aAfter?.businessName).toBe("Seller A Store");
    expect(aAfter?.settings.codLimit).toBe(50000);
    expect((await User.findById(b.user._id).lean())?.businessName).toBe("Hacked");

    // B's logo upload lands on B, never on A.
    const up = await callRoute(uploadLogo, makeRequest("/api/settings/logo", { method: "POST", formData: logoForm(PNG, "image/png"), cookie: b.cookie }));
    expect(up.status).toBe(200);
    expect((await User.findById(a.user._id).lean())?.businessProfile.logoFileId ?? null).toBeNull();

    // A deletion request by B doesn't touch A.
    await send(requestDeletion, "/api/settings/deletion", b.cookie, { confirm: true, sellerId: a.user._id.toString() });
    expect((await User.findById(a.user._id).lean())?.isActive).toBe(true);
    expect((await send(getSettings, "/api/settings", a.cookie, undefined, "GET")).status).toBe(200);
  });
});
