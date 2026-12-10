import { z } from "zod";

import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { submitContact } from "@/services/contact";

/**
 * Public: POST /api/contact { name, phone, businessName?, city?, message?, website? (honeypot) }
 * → stores a lead and notifies the admins. Rate-limited per IP (5/hour) and per phone (3/day).
 */
export const POST = withApi(async (req) => {
  const body = await parseBody(req, z.looseObject({}));
  const source = body.source === "contact_page" ? "contact_page" : "landing";
  const result = await submitContact(body, { ip: clientIp(req), userAgent: req.headers.get("user-agent"), source });
  return ok(result, { status: 201, message: "Thanks! We'll WhatsApp you within one working day.", headers: { "Cache-Control": "no-store" } });
});
