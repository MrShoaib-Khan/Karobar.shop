import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getClaim } from "@/services/returns";

/** GET /api/returns/claims/:claimId */
export const GET = withApi<{ claimId: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getClaim(sellerId, (await params).claimId));
});
