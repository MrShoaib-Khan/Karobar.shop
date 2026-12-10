"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import NotificationPrefsSection from "@/components/notifications/NotificationPrefsSection";

import { Card, ErrorState, PageHeader, SkeletonText, Tabs } from "@/components/ui";

import AccountSection from "./AccountSection";
import DangerSection from "./DangerSection";
import HoursSection from "./HoursSection";
import OrdersSection from "./OrdersSection";
import PlanBillingSection from "./PlanBillingSection";
import ProfileSection from "./ProfileSection";
import { useSettings } from "./useSettings";

const TABS = [
  { value: "profile", label: "Business profile" },
  { value: "hours", label: "Operating hours" },
  { value: "account", label: "Account" },
  { value: "orders", label: "Order settings" },
  { value: "notifications", label: "Notifications" },
  { value: "billing", label: "Plan & billing" },
  { value: "danger", label: "Danger zone" },
] as const;
type Tab = (typeof TABS)[number]["value"];

const isTab = (v: string | null): v is Tab => TABS.some((t) => t.value === v);

export default function SettingsPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requested = searchParams.get("tab");
  const tab: Tab = isTab(requested) ? requested : "profile";
  const { data, isLoading, error, refetch } = useSettings();

  const setTab = (value: Tab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "profile") params.delete("tab");
    else params.set("tab", value);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title="Settings" description="Your business profile, opening hours, account, notifications and plan." />
      <Tabs<Tab> ariaLabel="Settings sections" items={TABS.map((t) => ({ value: t.value, label: t.label }))} value={tab} onChange={setTab} bleed={false} className="mb-4" />
      {isLoading ? (
        <Card className="p-5">
          <SkeletonText lines={6} />
        </Card>
      ) : error || !data ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : (
        <div role="tabpanel" aria-label={TABS.find((t) => t.value === tab)?.label}>
          {tab === "profile" && <ProfileSection settings={data} />}
          {tab === "hours" && <HoursSection settings={data} />}
          {tab === "account" && <AccountSection settings={data} />}
          {tab === "orders" && <OrdersSection settings={data} />}
          {tab === "notifications" && <NotificationPrefsSection />}
          {tab === "billing" && <PlanBillingSection />}
          {tab === "danger" && <DangerSection />}
        </div>
      )}
    </div>
  );
}
