/**
 * The security headers in next.config.ts apply to pages and API responses alike. Matching uses
 * Next's own path matcher, so this checks exactly what `next start` / Vercel will send.
 */
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { describe, expect, it } from "vitest";

import nextConfig, { contentSecurityPolicy, securityHeaders } from "../../../next.config";

async function headersFor(pathname: string): Promise<Record<string, string>> {
  const rules = (await nextConfig.headers!()) ?? [];
  const out: Record<string, string> = {};
  for (const rule of rules) {
    if (getPathMatch(rule.source)(pathname) === false) continue;
    for (const h of rule.headers) out[h.key.toLowerCase()] = h.value; // the last match wins, like Next
  }
  return out;
}

const REQUIRED = ["content-security-policy", "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy"];

describe("security headers (next.config.ts)", () => {
  it.each(["/", "/dashboard/orders", "/track/abc123", "/pay/xyz", "/privacy"])("page %s gets every header", async (path) => {
    const h = await headersFor(path);
    for (const key of REQUIRED) expect(h[key], key).toBeTruthy();
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
  });

  it.each(["/api/me", "/api/contact", "/api/webhooks/whatsapp", "/api/cron/orders/sla"])("API %s gets every header", async (path) => {
    const h = await headersFor(path);
    for (const key of REQUIRED) expect(h[key], key).toBeTruthy();
    expect(h["x-content-type-options"]).toBe("nosniff");
  });

  it("uploaded files are sandboxed", async () => {
    const h = await headersFor("/api/files/507f1f77bcf86cd799439011");
    expect(h["content-security-policy"]).toBe("default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    expect(h["x-frame-options"]).toBe("DENY");
  });

  it("HSTS and upgrade-insecure-requests only for HTTPS production; no eval in production", () => {
    const prod = securityHeaders({ production: true, https: true });
    const localStart = securityHeaders({ production: true, https: false });
    const dev = securityHeaders({ production: false, https: false });
    expect(prod.find((h) => h.key === "Strict-Transport-Security")?.value).toMatch(/max-age=\d{8}/);
    expect(localStart.find((h) => h.key === "Strict-Transport-Security")).toBeUndefined();
    expect(dev.find((h) => h.key === "Strict-Transport-Security")).toBeUndefined();
    expect(contentSecurityPolicy({ production: true, https: true })).toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy({ production: true, https: false })).not.toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy({ production: true, https: true })).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy({ production: false, https: false })).toContain("unsafe-eval");
  });

  it("allows the JazzCash hosted checkout form and nothing else off-site", () => {
    const csp = contentSecurityPolicy({ production: true, https: true });
    expect(csp).toMatch(/form-action 'self' https:\/\/sandbox\.jazzcash\.com\.pk https:\/\/payments\.jazzcash\.com\.pk/);
    expect(csp).toMatch(/connect-src 'self'(;|$)/);
    expect(csp).toMatch(/script-src 'self' 'unsafe-inline'(;|$)/);
  });

  it("hides the X-Powered-By header", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
