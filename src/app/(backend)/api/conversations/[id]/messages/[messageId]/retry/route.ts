import { ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { retryMessage } from "@/services/conversations";

type Params = { id: string; messageId: string };

/** POST /api/conversations/:id/messages/:messageId/retry — send a failed message again now. */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id, messageId } = await params;
  const message = await retryMessage(sellerId, id, messageId);
  return ok(message, { message: message.status === "sent" ? "Sent" : "Still failing. We'll keep trying." });
});
