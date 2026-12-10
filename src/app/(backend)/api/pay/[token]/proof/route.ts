import { badRequest, ok, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { submitProof } from "@/services/payments";

type Params = { token: string };

/** POST /api/pay/:token/proof multipart { file, method, amount, reference?, senderName? } — public, rate-limited. */
export const POST = withApi<Params>(async (req, { params }) => {
  const { token } = await params;
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest("Please upload the screenshot as a form", undefined, "INVALID_FORM");
  }
  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : undefined;
  };
  const fields = { method: text("method"), amount: text("amount"), reference: text("reference"), senderName: text("senderName") };
  return ok(await submitProof(token, fields, form.get("file"), { ip: clientIp(req) }), { status: 201, message: "Screenshot sent" });
});
