import { ok, parseBody, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { getSettings, saveOnboardingStep } from "@/services/settings";
import { onboardingStepSchema } from "@/validators/settings";

/** GET → the seller's settings snapshot (`onboarding` + `profile` are what the wizard uses). */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await getSettings(sellerId));
});

/**
 * PATCH one step:
 *   { step: "business", businessName, category }
 *   { step: "location", city, province?, address? }
 *   { step: "product" | "channel", action: "done" | "skip" }
 * → the updated settings snapshot. 409 ONBOARDING_STEP_LOCKED when an earlier step is unfinished.
 */
export const PATCH = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const input = await parseBody(req, onboardingStepSchema);
  return ok(await saveOnboardingStep(sellerId, input));
});
