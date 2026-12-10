import type { Metadata } from "next";
import type { ReactNode } from "react";

import AppProviders from "@/components/providers/AppProviders";

export const metadata: Metadata = {
  title: "Pay for your order",
  robots: { index: false, follow: false },
};

/** Public customer pages (no login). */
export default function PayLayout({ children }: { children: ReactNode }) {
  return (
    <AppProviders>
      <div className="min-h-dvh bg-surface">{children}</div>
    </AppProviders>
  );
}
