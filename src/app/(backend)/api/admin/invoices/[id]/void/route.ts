import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/services/admin";
import { serializeInvoiceAdmin, voidInvoice } from "@/services/billing";
import { reasonSchema } from "@/validators/admin";

export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const id = toObjectId((await params).id, "Invoice");
  const { reason } = await parseBody(req, reasonSchema);
  const invoice = await voidInvoice(id, reason);
  await audit(req, adminId, "invoice.void", invoice.sellerId, { invoiceId: id.toString(), invoiceNumber: invoice.invoiceNumber, total: invoice.total, reason });
  return ok(serializeInvoiceAdmin(invoice));
});
