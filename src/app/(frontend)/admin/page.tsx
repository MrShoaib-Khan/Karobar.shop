import { ShieldCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Card, EmptyState, PageHeader, SkeletonText } from "@/components/ui";
import { isHttpError } from "@/lib/api/errors";
import { requireAdmin } from "@/lib/auth";

/** Server-side role check (the proxy also guards /admin). Reads cookies, so it sits behind Suspense. */
async function AdminGate() {
  let adminName: string;
  try {
    const { admin } = await requireAdmin();
    adminName = admin.fullName;
  } catch (error) {
    if (isHttpError(error)) redirect(error.status === 401 ? "/auth/login?next=/admin" : "/dashboard");
    throw error;
  }

  return (
    <>
      <PageHeader title={`Welcome, ${adminName}`} description="Manage sellers, plans and billing." />
      <Card>
        <EmptyState
          icon={ShieldCheck}
          title="Admin panel is on the way"
          description="Sellers list, invites, custom plans, charges and invoices will appear here."
        />
      </Card>
    </>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <Card className="p-5">
          <SkeletonText lines={3} />
        </Card>
      }
    >
      <AdminGate />
    </Suspense>
  );
}
