import { Suspense, type ReactNode } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import AppProviders from "@/components/providers/AppProviders";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AppProviders>
      {/* The shell reads the pathname; on dynamic routes (/dashboard/orders/[id]) that is only known at request time. */}
      <Suspense fallback={<div className="min-h-dvh bg-surface" />}>
        <DashboardShell>{children}</DashboardShell>
      </Suspense>
    </AppProviders>
  );
}
