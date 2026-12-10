import { ok, toObjectId, withApi } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { notFound } from "@/lib/api/errors";
import Invoice, { type IInvoice } from "@/models/Invoice";
import User from "@/models/User";
import { paymentInstructions, serializeInvoiceAdmin } from "@/services/billing";

export const GET = withApi<{ id: string }>(async (req, { params }) => {
  await requireAdmin(req);
  const id = toObjectId((await params).id, "Invoice");
  const invoice = await Invoice.findById(id).lean<IInvoice>();
  if (!invoice) throw notFound("Invoice not found");
  const seller = await User.findById(invoice.sellerId, { businessName: 1, fullName: 1, phoneNumber: 1, email: 1, "businessProfile.city": 1, "businessProfile.address": 1 }).lean();
  return ok({
    ...serializeInvoiceAdmin(invoice),
    seller: seller
      ? { id: seller._id.toString(), businessName: seller.businessName || seller.fullName, fullName: seller.fullName, phone: seller.phoneNumber, email: seller.email ?? null, city: seller.businessProfile?.city ?? "", address: seller.businessProfile?.address ?? "" }
      : null,
    howToPay: paymentInstructions(),
  });
});
