import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { markRead } from "@/services/notifications";
import { notificationReadSchema } from "@/validators/notifications";

/** `PATCH /api/notifications/:id { read: boolean }` → `{ notification, unread }` (404 for another seller's id). */
export const PATCH = withApi<{ id: string }>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  const { read } = await parseBody(req, notificationReadSchema);
  return ok(await markRead(sellerId, id, read));
});
