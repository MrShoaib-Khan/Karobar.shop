import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthFallback } from "@/components/auth/AuthShell";
import LoginPanel from "@/components/auth/LoginPanel";

export const metadata: Metadata = { title: "Log in · Karobar.shop" };

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <LoginPanel />
    </Suspense>
  );
}
