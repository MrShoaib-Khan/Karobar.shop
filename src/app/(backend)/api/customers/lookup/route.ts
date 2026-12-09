import { badRequest, ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { isValidPhone } from "@/lib/phone";
import { lookupCustomerByPhone } from "@/services/customers";

/** GET /api/customers/lookup?phone=03001234567 → the customer or null. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const phone = req.nextUrl.searchParams.get("phone")?.trim() ?? "";
  if (!isValidPhone(phone)) throw badRequest("Enter a valid phone number", { phone: ["Enter a valid phone number, e.g. 0300 1234567"] }, "VALIDATION_ERROR");
  return ok(await lookupCustomerByPhone(sellerId, phone));
});
