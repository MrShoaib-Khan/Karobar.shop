import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { resolveClaim } from "@/services/returns";
import { resolveClaimSchema } from "@/validators/returns";

/** POST /api/returns/claims/:claimId/resolve { outcome: reimbursed|rejected, amount?, reason? } */
export const POST = withApi<{ claimId: string }>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { claimId } = await params;
  const body = await parseBody(req, resolveClaimSchema);
  return ok(await resolveClaim(sellerId, claimId, body, actor), { message: body.outcome === "reimbursed" ? "Reimbursement recorded" : "Claim closed" });
});
