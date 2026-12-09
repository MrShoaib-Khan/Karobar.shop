import { NextResponse, type NextRequest } from "next/server";

import { notFound, withApi } from "@/lib/api";
import { IMPERSONATION_TTL_SECONDS, createSessionToken, setSessionCookie, signSession } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { looksLikeEmail, normalizePhone } from "@/lib/phone";
import User from "@/models/User";

/**
 * DEV ONLY: `GET /api/dev/login?as=<email|phone>&next=/dashboard` signs in as that user and redirects.
 * Add `&impersonate=<seller email|phone>` (with an admin in `as`) for an impersonation session.
 * Used by scripts/screenshot.mjs. Disabled unless NODE_ENV !== "production" AND ENABLE_DEV_LOGIN=1.
 */
export const GET = withApi(async (req: NextRequest) => {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_LOGIN !== "1") throw notFound();

  const as = req.nextUrl.searchParams.get("as")?.trim() ?? "";
  const next = req.nextUrl.searchParams.get("next") ?? "/dashboard";
  await connectDB();
  const find = (id: string) => User.findOne(looksLikeEmail(id) ? { email: id.toLowerCase() } : { phoneNumber: normalizePhone(id) ?? id });
  const user = await find(as);
  if (!user) throw notFound("No user with that email/phone");

  const target = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  const res = NextResponse.redirect(new URL(target, req.url));

  const impersonate = req.nextUrl.searchParams.get("impersonate")?.trim();
  if (impersonate && user.role === "admin") {
    const seller = await find(impersonate);
    if (!seller || seller.role === "admin") throw notFound("No seller with that email/phone");
    const token = await signSession({ userId: seller._id.toString(), role: "seller", impersonatorId: user._id.toString() });
    return setSessionCookie(res, token, IMPERSONATION_TTL_SECONDS);
  }
  return setSessionCookie(res, await createSessionToken(user));
});
