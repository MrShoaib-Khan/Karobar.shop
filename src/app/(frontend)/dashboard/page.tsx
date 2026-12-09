
import WelcomeBanner from "@/components/dashboard/WelcomeBanner";
import StatsCards from "@/components/dashboard/StatsCards";
import SalesAnalytics from "@/components/dashboard/SalesAnalytics";
import AIAgent from "@/components/dashboard/AIAgent";
import RecentOrders from "@/components/dashboard/RecentOrders";
import TopProducts from "@/components/dashboard/TopProducts";
import ShippingRates from "@/components/dashboard/ShippingRates";
import PaymentMethods from "@/components/dashboard/PaymentMethods";
import GrowthBanner from "@/components/dashboard/GrowthBanner";
import OnboardingBanner from "@/components/onboarding/OnboardingBanner";

export default function DashboardPage() {
  return (
      <div className="space-y-4">
        {/* Unfinished setup reminder (dismissible) */}
        <OnboardingBanner />

        {/* Welcome */}
        <WelcomeBanner />

        {/* Statistics */}
        <StatsCards />

        {/* Analytics + AI */}
        <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[2.2fr_1fr]">
          <SalesAnalytics />
          <AIAgent />
        </div>

        {/* Orders + Products + Shipping */}
        <div className="grid grid-cols-1 gap-4">
          <div className="grid grid-cols-1">
            <RecentOrders />
          </div>

          <TopProducts />
          <ShippingRates />
        </div>

        {/* Footer sections */}
        <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[2.2fr_1fr]">
          <PaymentMethods />
          <GrowthBanner />
        </div>
      </div>
  );
}