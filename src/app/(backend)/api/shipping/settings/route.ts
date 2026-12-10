import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getShippingSettings, updateShippingSettings } from "@/services/shipping";
import { shippingSettingsSchema } from "@/validators/shipping";

/** GET /api/shipping/settings */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getShippingSettings(sellerId));
});

/** PUT /api/shipping/settings { useBusinessAddress, pickupAddress?, defaultCourierRule, preferredCourier?, fragileDefault, defaultWeightGrams } */
export const PUT = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const body = await parseBody(req, shippingSettingsSchema);
  return ok(await updateShippingSettings(sellerId, body), { message: "Shipping settings saved" });
});
