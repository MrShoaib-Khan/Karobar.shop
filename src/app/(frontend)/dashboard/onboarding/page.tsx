import type { Metadata } from "next";

import OnboardingWizard from "@/components/onboarding/OnboardingWizard";

export const metadata: Metadata = { title: "Set up your shop · Karobar.shop" };

export default function OnboardingPage() {
  return <OnboardingWizard />;
}
