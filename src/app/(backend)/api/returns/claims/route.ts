import { ok, parseBody, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { createClaim, listClaims } from "@/services/returns";
import { claimListQuerySchema, createClaimSchema } from "@/validators/returns";

/** GET /api/returns/claims?status=active|open|filed|reimbursed|rejected|all&orderId */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listClaims(sellerId, parseQuery(req.nextUrl.searchParams, claimListQuerySchema)));
});

/** POST /api/returns/claims { orderId, type, declaredValue?, description?, evidence?: fileIds, returnRequestId? } */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  const body = await parseBody(req, createClaimSchema);
  return ok(await createClaim(sellerId, body, actor), { status: 201, message: "Claim opened" });
});
