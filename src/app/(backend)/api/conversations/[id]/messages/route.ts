import { ok, parseBody, parseQuery, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { listMessages, sendSellerReply } from "@/services/conversations";
import { messagesQuerySchema, replySchema } from "@/validators/conversations";

type Params = { id: string };

/** GET /api/conversations/:id/messages?before=&limit= → { items (oldest first), nextBefore } */
export const GET = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  return ok(await listMessages(sellerId, (await params).id, parseQuery(req.nextUrl.searchParams, messagesQuerySchema)));
});

/** POST /api/conversations/:id/messages { text } | { template: { name, language, params } } */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId, userId } = await requireSeller(req);
  const body = await parseBody(req, replySchema);
  const message = await sendSellerReply(sellerId, userId, (await params).id, body);
  return ok(message, { status: 201, message: message.status === "failed" ? "Couldn't send. We'll retry automatically." : "Sent" });
});
