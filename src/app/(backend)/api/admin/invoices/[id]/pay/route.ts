import { ok, parseBody, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/services/admin";
import { recordInvoicePayment, serializeInvoiceAdmin } from "@/services/billing";
import { invoicePaySchema } from "@/validators/admin";

/** Records a full or part payment. */
export const POST = withApi<{ id: string }>(async (req, { params }) => {
  const { adminId } = await requireAdmin(req);
  const id = toObjectId((await params).id, "Invoice");
  const input = await parseBody(req, invoicePaySchema);
  const invoice = await recordInvoicePayment(id, input, adminId);
  await audit(req, adminId, "invoice.payment", invoice.sellerId, {
    invoiceId: id.toString(),
    invoiceNumber: invoice.invoiceNumber,
    amount: input.amount,
    method: input.method,
    reference: input.reference,
    after: { status: invoice.status, amountPaid: invoice.amountPaid },
  });
  return ok(serializeInvoiceAdmin(invoice));
});
