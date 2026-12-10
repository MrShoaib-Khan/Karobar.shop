import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getReturnPolicy, updateReturnPolicy } from "@/services/returns";
import { returnPolicySchema } from "@/validators/returns";

/** GET /api/return-policy → the seller's return policy (defaults when never saved). */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getReturnPolicy(sellerId));
});

/** PUT /api/return-policy { windowDays?, allowedReasons?, requirePhotoProof?, … } */
export const PUT = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const body = await parseBody(req, returnPolicySchema);
  return ok(await updateReturnPolicy(sellerId, body), { message: "Return policy saved" });
});
