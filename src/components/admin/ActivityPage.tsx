"use client";

import { useQuery } from "@tanstack/react-query";
import { History, X } from "lucide-react";

import { useUrlParams } from "@/components/orders/bits";
import { Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Select, SkeletonList, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet } from "@/lib/fetcher";
import type { Paginated } from "@/lib/api";
import type { AuditDTO } from "@/services/admin/activity";

import { ActivityItem } from "./ActivityItem";

type Group = "all" | "switch" | "plan" | "invite" | "charge" | "invoice" | "account";
const TABS: TabItem<Group>[] = [
  { value: "all", label: "All" },
  { value: "switch", label: "Switch-ins" },
  { value: "plan", label: "Plans" },
  { value: "invite", label: "Invites" },
  { value: "charge", label: "Charges" },
  { value: "invoice", label: "Invoices" },
  { value: "account", label: "Accounts" },
];

export default function ActivityPage() {
  const { values, page, set } = useUrlParams(["action", "adminId", "sellerId"] as const);
  const group = (values.action || "all") as Group;
  const params = { action: group === "all" ? undefined : group, adminId: values.adminId || undefined, sellerId: values.sellerId || undefined, page, limit: 30 };
  const q = useQuery({
    queryKey: ["admin", "activity", params],
    queryFn: () => apiGet<Paginated<AuditDTO> & { admins: { id: string; name: string }[] }>("/api/admin/activity", params),
    placeholderData: (p) => p,
  });
  const sellerName = values.sellerId ? q.data?.items.find((i) => i.seller?.id === values.sellerId)?.seller?.businessName : null;

  return (
    <>
      <PageHeader title="Activity" description="Every admin action — switch-ins, plan changes, invites, charges, invoices and account changes — with before and after." />
      <Card>
        <div className="space-y-3 border-b border-slate-100 px-4 pb-3 pt-3 sm:px-5">
          <Tabs<Group> items={TABS} value={group} onChange={(v) => set({ action: v === "all" ? "" : v })} ariaLabel="Action type" />
          <div className="flex flex-wrap items-center gap-2">
            {(q.data?.admins.length ?? 0) > 1 && (
              <Select
                aria-label="Admin"
                value={values.adminId}
                onChange={(e) => set({ adminId: e.target.value })}
                options={[{ value: "", label: "All admins" }, ...(q.data?.admins ?? []).map((a) => ({ value: a.id, label: a.name }))]}
                className="w-48"
              />
            )}
            {values.sellerId && (
              <Button size="sm" variant="secondary" onClick={() => set({ sellerId: "" })}>
                {sellerName ?? "One seller"} <X size={14} aria-hidden />
              </Button>
            )}
          </div>
        </div>
        {q.isLoading ? (
          <SkeletonList rows={6} />
        ) : q.error && !q.data ? (
          <ErrorState onRetry={() => void q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState icon={History} title="Nothing logged yet" />
        ) : (
          <div className={cn(q.isFetching && "opacity-70")}>
            <ul className="divide-y divide-slate-100">
              {q.data.items.map((a) => (
                <ActivityItem key={a.id} a={a} />
              ))}
            </ul>
            <Pagination page={q.data.page} totalPages={q.data.totalPages} total={q.data.total} limit={q.data.limit} onPageChange={(p) => set({ page: p })} className="border-t border-slate-100" />
          </div>
        )}
      </Card>
    </>
  );
}
