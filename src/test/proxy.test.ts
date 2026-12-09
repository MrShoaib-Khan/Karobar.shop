import { describe, expect, it } from "vitest";

import { signSession } from "@/lib/auth/session";
import { proxy } from "@/proxy";
import { makeRequest } from "@/test/helpers";

const ID = "507f1f77bcf86cd799439011";
const cookieFor = async (payload: Parameters<typeof signSession>[0], ttl?: number) =>
  `auth_token=${await signSession(payload, ttl === undefined ? {} : { ttlSeconds: ttl })}`;

function location(res: Response) {
  const loc = res.headers.get("location");
  return loc ? new URL(loc).pathname + new URL(loc).search : null;
}

describe("proxy", () => {
  it("redirects anonymous users from /dashboard to login with next", async () => {
    const res = await proxy(makeRequest("/dashboard/orders?page=2"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/auth/login?next=%2Fdashboard%2Forders%3Fpage%3D2");
  });

  it("rejects forged, tampered and expired tokens", async () => {
    const valid = await cookieFor({ userId: ID, role: "seller" });
    const tampered = valid.slice(0, -3) + (valid.endsWith("a") ? "bbb" : "aaa");
    const expired = await cookieFor({ userId: ID, role: "seller" }, -10);
    for (const cookie of ["auth_token=not-a-jwt", tampered, expired]) {
      const res = await proxy(makeRequest("/dashboard", { cookie }));
      expect(location(res), cookie).toMatch(/^\/auth\/login/);
      expect(res.headers.getSetCookie().join(";")).toContain("auth_token=;");
    }
  });

  it("lets sellers into /dashboard and keeps them out of /admin", async () => {
    const cookie = await cookieFor({ userId: ID, role: "seller" });
    const ok = await proxy(makeRequest("/dashboard/products", { cookie }));
    expect(ok.headers.get("location")).toBeNull();
    expect(ok.headers.get("x-middleware-next")).toBe("1");
    expect(location(await proxy(makeRequest("/admin", { cookie })))).toBe("/dashboard");
  });

  it("routes admins to /admin, and lets impersonating admins into both", async () => {
    const admin = await cookieFor({ userId: ID, role: "admin" });
    expect(location(await proxy(makeRequest("/dashboard", { cookie: admin })))).toBe("/admin");
    expect((await proxy(makeRequest("/admin/sellers", { cookie: admin }))).headers.get("location")).toBeNull();

    const imp = await cookieFor({ userId: ID, role: "seller", impersonatorId: "507f1f77bcf86cd799439012" });
    expect((await proxy(makeRequest("/dashboard", { cookie: imp }))).headers.get("location")).toBeNull();
    expect((await proxy(makeRequest("/admin", { cookie: imp }))).headers.get("location")).toBeNull();
  });

  it("sends logged-in users away from auth pages", async () => {
    const seller = await cookieFor({ userId: ID, role: "seller" });
    expect(location(await proxy(makeRequest("/auth/login", { cookie: seller })))).toBe("/dashboard");
    const admin = await cookieFor({ userId: ID, role: "admin" });
    expect(location(await proxy(makeRequest("/auth/register", { cookie: admin })))).toBe("/admin");
    expect((await proxy(makeRequest("/auth/login"))).headers.get("location")).toBeNull();
  });
});
