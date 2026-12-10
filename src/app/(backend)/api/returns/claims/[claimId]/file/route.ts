import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { fileClaim } from "@/services/returns";
import { fileClaimSchema } from "@/validators/returns";

/** POST /api/returns/claims/:claimId/file { courierReference } — raised with the courier. */
export const POST = withApi<{ claimId: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { claimId } = await params;
  const body = await parseBody(req, fileClaimSchema);
  return ok(await fileClaim(sellerId, claimId, body, actor), { message: "Claim marked as filed" });
});
