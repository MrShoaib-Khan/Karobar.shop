import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { updateOrderSettings } from "@/services/settings";
import { orderSettingsSchema } from "@/validators/settings";

/** PATCH { confirmSlaHours?, codLimit? (integer PKR), autoCancelUnconfirmed?, lowStockAlerts? } → settings snapshot. */
export const PATCH = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, orderSettingsSchema);
  return ok(await updateOrderSettings(sellerId, input), { message: "Saved" });
});
