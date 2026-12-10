import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import AppProviders from "@/components/providers/AppProviders";

export const metadata: Metadata = {
  title: "Track your order — Karobar.shop",
  description: "Order status, delivery and returns.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#059669" };

/** Public customer pages (no login). */
export default function TrackLayout({ children }: { children: ReactNode }) {
  return <AppProviders>{children}</AppProviders>;
}
