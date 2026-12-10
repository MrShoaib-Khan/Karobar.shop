import { ok, parseBody, withApi } from "@/lib/api";
import { clientIp } from "@/lib/auth";
import { appBaseUrl } from "@/lib/payments";
import { startCheckout } from "@/services/payments";
import { checkoutSchema } from "@/validators/payments";

type Params = { token: string };

/** POST /api/pay/:token/checkout { method } → { redirectUrl } or { formPost: { action, fields } }. Public, rate-limited. */
export const POST = withApi<Params>(async (req, { params }) => {
  const { token } = await params;
  const { method } = await parseBody(req, checkoutSchema);
  return ok(await startCheckout(token, method, { ip: clientIp(req), baseUrl: appBaseUrl(req.nextUrl.origin) }));
});
