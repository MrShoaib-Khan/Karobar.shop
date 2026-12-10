import type { MetadataRoute } from "next";

import { siteUrl } from "@/components/landing/site";

/** Crawl the public site; keep seller, admin and customer-link pages out of search engines. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/api/", "/pay/", "/track/", "/print/", "/auth/connect-social"] }],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
