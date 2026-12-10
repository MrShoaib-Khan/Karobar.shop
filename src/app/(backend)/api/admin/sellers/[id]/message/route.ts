import { badRequest, ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit, deliver, sellerContact } from "@/services/admin";
import { messageSchema } from "@/validators/admin";

/** Sends the seller an SMS and/or email. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const sellerId = toObjectId((await params).id, "Seller");
  const input = await parseBody(req, messageSchema);
  const contact = await sellerContact(sellerId);
  if (input.email && !input.sms && !contact.email) throw badRequest("This seller has no email address. Send an SMS instead.", { email: ["No email on file"] });
  const delivery = await deliver(
    { phone: contact.phone, email: contact.email },
    { subject: input.subject || `A message from Karobar.shop`, text: input.text },
    { sms: input.sms, email: input.email }
  );
  if (delivery.sms !== "sent" && delivery.email !== "sent") throw badRequest(delivery.errors[0] ?? "The message couldn't be sent.", undefined, "NOT_SENT");
  await audit(req, adminId, "seller.message", sellerId, { text: input.text, subject: input.subject, sms: delivery.sms, email: delivery.email });
  return ok({ delivery });
});
