import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { markAllRead } from "@/services/notifications";
import { markAllReadSchema } from "@/validators/notifications";

/** `POST /api/notifications/read-all { group? }` → `{ updated, unread }`. */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const text = await req.text();
  const body = markAllReadSchema.parse(text ? JSON.parse(text) : {});
  return ok(await markAllRead(sellerId, body));
});
