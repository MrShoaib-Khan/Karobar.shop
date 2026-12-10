import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";

import AdminShell from "@/components/admin/AdminShell";
import AppProviders from "@/components/providers/AppProviders";

export const metadata: Metadata = { title: "Admin · Karobar.shop" };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AppProviders>
      {/* The shell reads the pathname, which on dynamic routes is only known at request time. */}
      <Suspense fallback={<div className="min-h-dvh bg-surface" />}>
        <AdminShell>{children}</AdminShell>
      </Suspense>
    </AppProviders>
  );
}
