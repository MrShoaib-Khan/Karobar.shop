import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthFallback } from "@/components/auth/AuthShell";
import SignupPanel from "@/components/auth/SignupPanel";

export const metadata: Metadata = { title: "Create your account · Karobar.shop" };

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <SignupPanel />
    </Suspense>
  );
}
