import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getPaymentSettings, updatePaymentSettings } from "@/services/payments";
import { paymentSettingsSchema } from "@/validators/payments";

/** GET /api/payments/settings → which methods customers may use + where transfers go. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getPaymentSettings(sellerId));
});

/** PUT /api/payments/settings { cod, jazzcash, easypaisa, bankTransfer, card, instructions } */
export const PUT = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const body = await parseBody(req, paymentSettingsSchema);
  return ok(await updatePaymentSettings(sellerId, body), { message: "Payment settings saved" });
});
