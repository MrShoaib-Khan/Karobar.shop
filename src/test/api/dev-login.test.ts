import { afterEach, describe, expect, it } from "vitest";

import { GET as devLogin } from "@/app/(backend)/api/dev/login/route";
import { verifySession } from "@/lib/auth";
import { callRoute, createTestAdmin, createTestSeller, makeRequest } from "@/test/helpers";

describe("dev login route", () => {
  afterEach(() => {
    delete process.env.ENABLE_DEV_LOGIN;
  });

  it("is disabled unless ENABLE_DEV_LOGIN=1", async () => {
    const { user } = await createTestSeller();
    const res = await callRoute(devLogin, makeRequest("/api/dev/login", { searchParams: { as: user.email! } }));
    expect(res.status).toBe(404);
  });

  it("signs in and supports impersonation when enabled", async () => {
    process.env.ENABLE_DEV_LOGIN = "1";
    const seller = await createTestSeller();
    const admin = await createTestAdmin();

    const res = await callRoute(devLogin, makeRequest("/api/dev/login", { searchParams: { as: seller.user.phoneNumber, next: "//evil.com" } }));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/dashboard");
    expect((await verifySession(res.sessionCookie!.split("=")[1]))?.userId).toBe(seller.user._id.toString());

    const imp = await callRoute(devLogin, makeRequest("/api/dev/login", { searchParams: { as: admin.user.email!, impersonate: seller.user.email! } }));
    expect(await verifySession(imp.sessionCookie!.split("=")[1])).toMatchObject({ userId: seller.user._id.toString(), impersonatorId: admin.user._id.toString() });
  });
});
