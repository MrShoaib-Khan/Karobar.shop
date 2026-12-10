import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getSellerBilling } from "@/services/billing";

/** The seller's plan, invoices, open charges and how to pay (read-only). */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getSellerBilling(sellerId));
});
