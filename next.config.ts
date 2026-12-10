import type { NextConfig } from "next";

/**
 * Security headers (docs/SECURITY.md). CSP without nonces (Next's guide "Without Nonces") so
 * pages stay static/cacheable: Next's inline bootstrap scripts need 'unsafe-inline'; dev also
 * needs 'unsafe-eval' (React debugging) and websockets (HMR).
 */
const JAZZCASH_FORM_ORIGINS = ["https://sandbox.jazzcash.com.pk", "https://payments.jazzcash.com.pk"];

export interface HeaderEnv {
  production: boolean;
  /** Served over HTTPS only (Vercel, or an https APP_URL): adds HSTS + upgrade-insecure-requests. */
  https: boolean;
}

/** Evaluated when Next reads the config (build / start). A local `next start` on http://localhost stays usable. */
function currentEnv(): HeaderEnv {
  const production = process.env.NODE_ENV === "production";
  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "";
  return { production, https: production && (process.env.VERCEL === "1" || appUrl.startsWith("https://")) };
}

export function contentSecurityPolicy(env: HeaderEnv = currentEnv()): string {
  const dev = !env.production;
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // Product photos, logos and proofs come from /api/files; https: allows courier labels / avatars.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    // The JazzCash hosted checkout is a form POST from the pay page.
    `form-action 'self' ${JAZZCASH_FORM_ORIGINS.join(" ")}`,
    "frame-ancestors 'none'",
    ...(env.https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function securityHeaders(env: HeaderEnv = currentEnv()) {
  const headers = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(env) },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  if (env.https) headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" });
  return headers;
}

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders() },
      // Uploaded files (photos, payment screenshots) are served inline: never let one run as a page.
      { source: "/api/files/:path*", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }] },
    ];
  },
};

export default nextConfig;
