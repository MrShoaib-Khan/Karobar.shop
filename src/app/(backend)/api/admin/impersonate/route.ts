import { z } from "zod";

import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp, requireAdmin, setSessionCookie, startImpersonation } from "@/lib/auth";

const bodySchema = z.object({ sellerId: z.string().trim().min(1, "sellerId is required") });

/** Admin switches into a seller account (2h session). Works while already impersonating. */
export const POST = withApi(async (req) => {
  const { adminId } = await requireAdmin(req);
  const { sellerId } = await parseBody(req, bodySchema);
  const { token, maxAge, seller } = await startImpersonation(adminId, sellerId, { ip: clientIp(req) });
  return setSessionCookie(ok({ seller, redirectTo: "/dashboard" }), token, maxAge);
});
