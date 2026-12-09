import { Settings } from "lucide-react";

import ComingSoon from "@/components/dashboard/ComingSoon";

export default function SettingsPage() {
  return <ComingSoon title="Settings" description="Your business profile and account." icon={Settings} what="Update your logo, city, address, opening hours and account details." />;
}
