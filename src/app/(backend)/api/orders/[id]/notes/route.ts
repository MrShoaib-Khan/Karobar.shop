import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { addNote, getOrder } from "@/services/orders";
import { orderNoteSchema } from "@/validators/orders";

type Params = { id: string };

/** GET /api/orders/:id/notes — internal notes, oldest first. */
export const GET = withApi<Params>(async (req, { params }) => {
  const { sellerId } = await requireSeller(req);
  const { id } = await params;
  return ok((await getOrder(sellerId, id)).notes);
});

/** POST /api/orders/:id/notes { text } */
export const POST = withApi<Params>(async (req, { params }) => {
  const { sellerId, actor } = await requireSeller(req);
  const { id } = await params;
  const { text } = await parseBody(req, orderNoteSchema);
  return ok(await addNote(sellerId, id, text, actor), 201);
});
