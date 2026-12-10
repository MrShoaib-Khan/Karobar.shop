import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getPreferences, updatePreferences } from "@/services/notifications";
import { notificationPrefsSchema } from "@/validators/notifications";

/** `GET /api/notifications/preferences` → `{ email: { <group>: boolean }, dailyDigest, emailAddress }`. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getPreferences(sellerId));
});

/** `PUT /api/notifications/preferences { email?: { <group>: boolean }, dailyDigest? }` (in-app is always on). */
export const PUT = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, notificationPrefsSchema);
  return ok(await updatePreferences(sellerId, input), { message: "Saved" });
});
