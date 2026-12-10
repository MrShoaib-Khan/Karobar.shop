"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronRight, Inbox, MapPin, Phone, UserPlus } from "lucide-react";
import Link from "next/link";

import { useUrlParams } from "@/components/orders/bits";
import { Badge, Button, ButtonLink, Card, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, SkeletonList, Tabs, useToast, type BadgeTone, type TabItem } from "@/components/ui";
import { LEAD_STATUS_LABELS, type LeadStatus } from "@/constants/leads";
import { cn } from "@/lib/cn";
import { apiGet, apiPatch } from "@/lib/fetcher";
import type { Paginated } from "@/lib/api";
import type { LeadDTO } from "@/services/admin/leads";

import { useAdminInvalidate } from "./dialogs";
import { displayPhone, formatDateTime } from "./lib";
import { SellerAvatar } from "./SellerAvatar";
import { WhatsAppButton } from "./share";

type Filter = "all" | LeadStatus;
type LeadsResponse = Paginated<LeadDTO> & { counts: Record<LeadStatus, number> };

const STATUS_TONE: Record<LeadStatus, BadgeTone> = { new: "blue", contacted: "amber", converted: "green", lost: "gray" };

function LeadRow({ lead }: { lead: LeadDTO }) {
  const toast = useToast();
  const invalidate = useAdminInvalidate();
  const update = useMutation({
    mutationFn: (status: LeadStatus) => apiPatch<LeadDTO>(`/api/admin/leads/${lead.id}`, { status }),
    onSuccess: (l) => {
      toast.success(`Marked as ${LEAD_STATUS_LABELS[l.status].toLowerCase()}`);
      void invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't update the lead"),
  });
  const waText = `Assalam o Alaikum ${lead.name}! This is Karobar.shop — thanks for your message about ${lead.businessName ?? "your business"}.`;
  const wa = `https://wa.me/${lead.phone.replace(/\D/g, "")}?text=${encodeURIComponent(waText)}`;
  const open = lead.status === "new" || lead.status === "contacted";

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-start gap-3">
        <SellerAvatar name={lead.businessName || lead.name} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{lead.businessName || lead.name}</span>
            <Badge tone={STATUS_TONE[lead.status]}>{LEAD_STATUS_LABELS[lead.status]}</Badge>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
            <span>{lead.businessName ? lead.name : "No business name"}</span>
            <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-emerald-700">
              <Phone size={12} aria-hidden /> {displayPhone(lead.phone)}
            </a>
            {lead.city && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} aria-hidden /> {lead.city}
              </span>
            )}
          </p>
          {lead.message && <p className="mt-2 whitespace-pre-line rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">{lead.message}</p>}
          <p className="mt-1.5 text-xs text-slate-400">
            Asked {formatDateTime(lead.createdAt)}
            {lead.invite ? ` · invite ${lead.invite.status === "accepted" ? "accepted" : lead.invite.status}` : ""}
          </p>
        </div>
        {lead.sellerId && (
          <Link href={`/admin/sellers/${lead.sellerId}`} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50">
            Open seller <ChevronRight size={14} aria-hidden />
          </Link>
        )}
      </div>
      {open && (
        <div className="mt-3 flex flex-wrap gap-2 sm:pl-12">
          {!lead.invite && (
            <ButtonLink href={`/admin/invites/new?lead=${lead.id}`} size="sm" icon={<UserPlus size={14} aria-hidden />}>
              Invite
            </ButtonLink>
          )}
          <WhatsAppButton href={wa} size="sm" label="WhatsApp" />
          {lead.status === "new" && (
            <Button size="sm" variant="secondary" loading={update.isPending && update.variables === "contacted"} onClick={() => update.mutate("contacted")}>
              Mark contacted
            </Button>
          )}
          <Button size="sm" variant="ghost" loading={update.isPending && update.variables === "lost"} onClick={() => update.mutate("lost")}>
            Not interested
          </Button>
        </div>
      )}
      {lead.status === "lost" && (
        <div className="mt-3 sm:pl-12">
          <Button size="sm" variant="ghost" loading={update.isPending} onClick={() => update.mutate("new")}>
            Move back to new
          </Button>
        </div>
      )}
    </li>
  );
}

export default function LeadsPage() {
  const { values, page, set } = useUrlParams(["status", "search"] as const);
  const status = (values.status || "new") as Filter;
  const params = { status, search: values.search || undefined, page, limit: 20 };
  const q = useQuery({ queryKey: ["admin", "leads", params], queryFn: () => apiGet<LeadsResponse>("/api/admin/leads", params), placeholderData: (p) => p });

  const counts = q.data?.counts;
  const tabs: TabItem<Filter>[] = [
    { value: "new", label: "New", count: counts?.new || undefined },
    { value: "contacted", label: "Contacted", count: counts?.contacted || undefined },
    { value: "converted", label: "Signed up", count: counts?.converted || undefined },
    { value: "lost", label: "Not interested" },
    { value: "all", label: "All" },
  ];

  return (
    <>
      <PageHeader title="Leads" description="Businesses that asked about pricing on the website. Call or WhatsApp them, then send an invite." />
      <Card>
        <div className="space-y-3 border-b border-slate-100 px-4 pb-3 pt-3 sm:px-5">
          <Tabs<Filter> items={tabs} value={status} onChange={(v) => set({ status: v === "new" ? "" : v })} ariaLabel="Lead status" />
          <SearchInput defaultValue={values.search} onSearch={(v) => set({ search: v })} placeholder="Name, business, city or phone" />
        </div>
        {q.isLoading ? (
          <SkeletonList rows={5} />
        ) : q.error && !q.data ? (
          <ErrorState onRetry={() => void q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState
            icon={Inbox}
            title={values.search ? "No leads match" : status === "new" ? "No new leads" : "Nothing here"}
            description="When someone fills in the contact form on the website, they show up here."
          />
        ) : (
          <div className={cn(q.isFetching && "opacity-70")}>
            <ul className="divide-y divide-slate-100">
              {q.data.items.map((l) => (
                <LeadRow key={l.id} lead={l} />
              ))}
            </ul>
            <Pagination page={q.data.page} totalPages={q.data.totalPages} total={q.data.total} limit={q.data.limit} onPageChange={(p) => set({ page: p })} className="border-t border-slate-100" />
          </div>
        )}
      </Card>
    </>
  );
}
