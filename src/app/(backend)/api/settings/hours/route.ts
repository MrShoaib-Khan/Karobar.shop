import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { updateOperatingHours } from "@/services/settings";
import { operatingHoursSchema } from "@/validators/settings";

/** PUT { operatingHours: { mon..sun: { open: "09:00", close: "21:00", closed } } } → settings snapshot. */
export const PUT = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, operatingHoursSchema);
  return ok(await updateOperatingHours(sellerId, input), { message: "Saved" });
});
