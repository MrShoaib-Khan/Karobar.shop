import type { Metadata } from "next";

import HomeView from "@/components/dashboard/home/HomeView";
import OnboardingBanner from "@/components/onboarding/OnboardingBanner";

export const metadata: Metadata = { title: "Dashboard · Karobar.shop" };

export default function DashboardPage() {
  return (
    <div className="space-y-4">
      {/* Unfinished setup reminder (dismissible) */}
      <OnboardingBanner />
      <HomeView />
    </div>
  );
}
