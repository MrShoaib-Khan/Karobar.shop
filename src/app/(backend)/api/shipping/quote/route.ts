import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { quoteRates, toSellerQuotes } from "@/services/shipping";
import { quoteSchema } from "@/validators/shipping";

/** POST /api/shipping/quote { destinationCity, weightGrams, codAmount, dimensionsCm?, fragile?, originCity? } → courier comparison (final prices only). */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const body = await parseBody(req, quoteSchema);
  await enforceRateLimit(`shipping-quote:${sellerId.toString()}`, 120, 60);
  return ok(toSellerQuotes(await quoteRates({ sellerId, ...body })));
});
