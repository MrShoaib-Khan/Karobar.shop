import { ok, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { listNotifications } from "@/services/notifications";
import { notificationListQuerySchema } from "@/validators/notifications";

/** `GET /api/notifications?page&limit&filter=all|unread&group=` → `{ items, total, page, limit, unread }` (newest first). */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listNotifications(sellerId, parseQuery(req.nextUrl.searchParams, notificationListQuerySchema)));
});
