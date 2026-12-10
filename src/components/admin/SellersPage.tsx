"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Loader2, Store, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";

import { useUrlParams } from "@/components/orders/bits";
import { Badge, ButtonLink, Card, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, Select, SkeletonList, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet } from "@/lib/fetcher";
import type { Paginated } from "@/lib/api";
import type { SellerListItem } from "@/services/admin/sellers";

import { SELLER_STATUS_BADGE, compactRs, displayPhone, formatRs, useSwitchInto } from "./lib";
import { SellerAvatar } from "./SellerAvatar";

const KEYS = ["search", "plan", "status", "onboarding", "overdue", "sort"] as const;
type Tab = "all" | "custom" | "free" | "overdue" | "suspended";
const TABS: TabItem<Tab>[] = [
  { value: "all", label: "All" },
  { value: "custom", label: "Custom plan" },
  { value: "free", label: "Free" },
  { value: "overdue", label: "Overdue" },
  { value: "suspended", label: "Suspended" },
];

function SwitchInButton({ seller, className }: { seller: SellerListItem; className?: string }) {
  const sw = useSwitchInto();
  if (seller.status !== "active") return null;
  const pending = sw.isPending && sw.variables === seller.id;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        sw.mutate(seller.id);
      }}
      disabled={sw.isPending}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60",
        className
      )}
    >
      {pending ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
      Switch in
      {!pending && <ArrowRight size={14} aria-hidden />}
    </button>
  );
}

function PlanBadge({ plan }: { plan: "free" | "custom" }) {
  return plan === "custom" ? <Badge tone="violet">Custom</Badge> : <Badge tone="gray">Free</Badge>;
}

export default function SellersPage() {
  const router = useRouter();
  const { values, page, set } = useUrlParams(KEYS);
  const tab: Tab = values.overdue ? "overdue" : values.status === "suspended" ? "suspended" : values.plan === "custom" ? "custom" : values.plan === "free" ? "free" : "all";
  const params = { search: values.search || undefined, plan: values.plan || undefined, status: values.status || undefined, onboarding: values.onboarding || undefined, overdue: values.overdue || undefined, sort: values.sort || undefined, page, limit: 20 };
  const q = useQuery({
    queryKey: ["admin", "sellers", params],
    queryFn: () => apiGet<Paginated<SellerListItem>>("/api/admin/sellers", params),
    placeholderData: (prev) => prev,
  });

  const setTab = (t: Tab) =>
    set({ plan: t === "custom" || t === "free" ? t : "", overdue: t === "overdue" ? "1" : "", status: t === "suspended" ? "suspended" : values.status === "suspended" ? "" : values.status });

  const open = (s: SellerListItem) => router.push(`/admin/sellers/${s.id}`);

  return (
    <>
      <PageHeader
        title="Sellers"
        description="Every business on Karobar. Tap Switch in to see and do exactly what they can."
        actions={
          <ButtonLink href="/admin/invites/new" icon={<UserPlus size={17} aria-hidden />}>
            Invite a business
          </ButtonLink>
        }
      />
      <Card>
        <div className="space-y-3 border-b border-slate-100 px-4 pb-3 pt-3 sm:px-5">
          <Tabs<Tab> items={TABS} value={tab} onChange={setTab} ariaLabel="Seller filters" />
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchInput defaultValue={values.search} onSearch={(v) => set({ search: v })} placeholder="Business, name, phone, email or city" className="sm:flex-1" />
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Select
                aria-label="Setup"
                value={values.onboarding}
                onChange={(e) => set({ onboarding: e.target.value })}
                options={[
                  { value: "", label: "Any setup" },
                  { value: "done", label: "Setup done" },
                  { value: "pending", label: "Setup not done" },
                ]}
                className="sm:w-40"
              />
              <Select
                aria-label="Sort"
                value={values.sort}
                onChange={(e) => set({ sort: e.target.value })}
                options={[
                  { value: "", label: "Newest first" },
                  { value: "gmv", label: "Most sales" },
                  { value: "orders", label: "Most orders" },
                  { value: "balance", label: "Most owed" },
                  { value: "name", label: "A–Z" },
                ]}
                className="sm:w-40"
              />
            </div>
          </div>
        </div>

        {q.isLoading ? (
          <SkeletonList rows={6} />
        ) : q.error && !q.data ? (
          <ErrorState onRetry={() => void q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState
            icon={Store}
            title={params.search || tab !== "all" ? "No sellers match" : "No sellers yet"}
            description={params.search || tab !== "all" ? "Try another search or filter." : "Invite your first business — on a free or a custom plan."}
            action={<ButtonLink href="/admin/invites/new">Invite a business</ButtonLink>}
          />
        ) : (
          <div className={cn(q.isFetching && "opacity-70 transition-opacity")}>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-3">Business</th>
                    <th className="px-3 py-3">Plan</th>
                    <th className="px-3 py-3 text-right">Orders 30d</th>
                    <th className="px-3 py-3 text-right">Sales 30d</th>
                    <th className="px-3 py-3 text-right">Balance due</th>
                    <th className="px-5 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {q.data.items.map((s) => {
                    const st = SELLER_STATUS_BADGE[s.status];
                    return (
                      <tr key={s.id} onClick={() => open(s)} className="cursor-pointer transition hover:bg-emerald-50/40">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <SellerAvatar name={s.businessName} size="sm" />
                            <div className="min-w-0">
                              <p className="flex items-center gap-2 font-semibold text-slate-900">
                                <span className="truncate">{s.businessName}</span>
                                {s.status !== "active" && <Badge tone={st.tone}>{st.label}</Badge>}
                                {!s.onboardingDone && s.status === "active" && <Badge tone="blue">Setting up</Badge>}
                              </p>
                              <p className="truncate text-xs text-slate-500">{[s.fullName, s.city, displayPhone(s.phone)].filter(Boolean).join(" · ")}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <PlanBadge plan={s.planType} />
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{s.orders30d}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatRs(s.gmv30d)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {s.balanceDue ? <span className={cn("font-semibold", s.overdue ? "text-red-600" : "text-slate-900")}>{formatRs(s.balanceDue)}</span> : <span className="text-slate-400">—</span>}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <SwitchInButton seller={s} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Phone cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {q.data.items.map((s) => {
                const st = SELLER_STATUS_BADGE[s.status];
                return (
                  <li key={s.id} className="px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <button type="button" onClick={() => open(s)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                        <SellerAvatar name={s.businessName} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold text-slate-900">{s.businessName}</span>
                          <span className="block truncate text-xs text-slate-500">{[s.fullName, s.city].filter(Boolean).join(" · ")}</span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <PlanBadge plan={s.planType} />
                            {s.status !== "active" && <Badge tone={st.tone}>{st.label}</Badge>}
                            {!s.onboardingDone && s.status === "active" && <Badge tone="blue">Setting up</Badge>}
                          </span>
                        </span>
                      </button>
                      <SwitchInButton seller={s} />
                    </div>
                    <button type="button" onClick={() => open(s)} className="mt-3 grid w-full grid-cols-3 gap-2 rounded-xl bg-slate-50 px-3 py-2 text-left">
                      <span>
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Orders 30d</span>
                        <span className="text-sm font-bold text-slate-800">{s.orders30d}</span>
                      </span>
                      <span>
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Sales 30d</span>
                        <span className="text-sm font-bold text-slate-800">{compactRs(s.gmv30d)}</span>
                      </span>
                      <span>
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Owes</span>
                        <span className={cn("text-sm font-bold", s.overdue ? "text-red-600" : "text-slate-800")}>{s.balanceDue ? compactRs(s.balanceDue) : "—"}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <Pagination page={q.data.page} totalPages={q.data.totalPages} total={q.data.total} limit={q.data.limit} onPageChange={(p) => set({ page: p })} className="border-t border-slate-100" />
          </div>
        )}
      </Card>
    </>
  );
}
