"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Mail, MessageSquare, Send, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useUrlParams } from "@/components/orders/bits";
import { Badge, Button, ButtonLink, Card, ConfirmDialog, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, SkeletonList, StatusBadge, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet } from "@/lib/fetcher";
import type { Paginated } from "@/lib/api";
import type { InviteDTO } from "@/services/admin/invites";
import { planSummary } from "@/services/billing/labels";

import { useAdminAction } from "./dialogs";
import { displayPhone, formatDate } from "./lib";
import { SellerAvatar } from "./SellerAvatar";
import { CopyButton, WhatsAppButton } from "./share";

type Status = "all" | "pending" | "accepted" | "expired" | "revoked";
type InvitesResponse = Paginated<InviteDTO> & { counts: Record<Exclude<Status, "all">, number> };

function InviteRow({ i, onRevoke }: { i: InviteDTO; onRevoke: (i: InviteDTO) => void }) {
  const resend = useAdminAction<object>(`/api/admin/invites/${i.id}/resend`, i.status === "expired" ? "Invite renewed and sent" : "Invite sent again");
  const canResend = i.status === "pending" || i.status === "expired";
  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-start gap-3">
        <SellerAvatar name={i.businessName} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{i.businessName}</span>
            <StatusBadge status={i.status} />
            <Badge tone={i.plan.planType === "custom" ? "violet" : "gray"}>{i.plan.planType === "custom" ? "Custom" : "Free"}</Badge>
          </p>
          <p className="mt-0.5 truncate text-xs text-slate-500">{[i.fullName, i.phone ? displayPhone(i.phone) : null, i.email].filter(Boolean).join(" · ")}</p>
          <p className="mt-1 text-xs text-slate-500">
            {i.plan.planType === "custom" ? `${planSummary(i.plan, { showMarkup: true })} · ` : ""}
            {i.status === "accepted" ? `Joined ${formatDate(i.acceptedAt)}` : i.status === "pending" ? `Expires ${formatDate(i.expiresAt)}` : i.status === "expired" ? `Expired ${formatDate(i.expiresAt)}` : "Revoked"}
          </p>
          {i.lastSentAt && i.status !== "accepted" && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400">
              Sent {formatDate(i.lastSentAt)}
              {i.sentVia.includes("sms") && <MessageSquare size={11} aria-label="by SMS" />}
              {i.sentVia.includes("email") && <Mail size={11} aria-label="by email" />}
              {i.sendCount > 1 ? ` · ${i.sendCount} times` : ""}
            </p>
          )}
        </div>
        {i.acceptedSeller && (
          <Link href={`/admin/sellers/${i.acceptedSeller.id}`} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50">
            Open seller <ChevronRight size={14} aria-hidden />
          </Link>
        )}
      </div>
      {(i.link || canResend) && (
        <div className="mt-3 flex flex-wrap gap-2 pl-12">
          {i.link && <CopyButton text={i.link} size="sm" />}
          {i.whatsappUrl && <WhatsAppButton href={i.whatsappUrl} size="sm" label="WhatsApp" />}
          {canResend && (
            <Button size="sm" variant="secondary" icon={<Send size={14} aria-hidden />} loading={resend.isPending} onClick={() => resend.mutate({ send: { sms: true, email: true } })}>
              {i.status === "expired" ? "Renew & send" : "Resend"}
            </Button>
          )}
          {i.status === "pending" && (
            <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => onRevoke(i)}>
              Revoke
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

export default function InvitesPage() {
  const { values, page, set } = useUrlParams(["status", "search"] as const);
  const status = (values.status || "all") as Status;
  const params = { status, search: values.search || undefined, page, limit: 20 };
  const q = useQuery({ queryKey: ["admin", "invites", params], queryFn: () => apiGetInvites(params), placeholderData: (p) => p });
  const [revoke, setRevoke] = useState<InviteDTO | null>(null);
  const revokeM = useAdminAction<object>(() => `/api/admin/invites/${revoke?.id}/revoke`, "Invite revoked", () => setRevoke(null));

  const counts = q.data?.counts;
  const tabs: TabItem<Status>[] = [
    { value: "all", label: "All" },
    { value: "pending", label: "Waiting", count: counts?.pending },
    { value: "accepted", label: "Joined", count: counts?.accepted },
    { value: "expired", label: "Expired", count: counts?.expired },
    { value: "revoked", label: "Revoked" },
  ];

  return (
    <>
      <PageHeader
        title="Invites"
        description="Businesses you've invited, and whether they've joined."
        actions={
          <ButtonLink href="/admin/invites/new" icon={<UserPlus size={17} aria-hidden />}>
            Invite a business
          </ButtonLink>
        }
      />
      <Card>
        <div className="space-y-3 border-b border-slate-100 px-4 pb-3 pt-3 sm:px-5">
          <Tabs<Status> items={tabs} value={status} onChange={(v) => set({ status: v === "all" ? "" : v })} ariaLabel="Invite status" />
          <SearchInput defaultValue={values.search} onSearch={(v) => set({ search: v })} placeholder="Business, name, phone or email" />
        </div>
        {q.isLoading ? (
          <SkeletonList rows={5} />
        ) : q.error && !q.data ? (
          <ErrorState onRetry={() => void q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState icon={UserPlus} title={status === "all" && !values.search ? "No invites yet" : "Nothing here"} description="Invite a business on a free or custom plan — they sign up with one link." action={<ButtonLink href="/admin/invites/new">Invite a business</ButtonLink>} />
        ) : (
          <div className={cn(q.isFetching && "opacity-70")}>
            <ul className="divide-y divide-slate-100">
              {q.data.items.map((i) => (
                <InviteRow key={i.id} i={i} onRevoke={setRevoke} />
              ))}
            </ul>
            <Pagination page={q.data.page} totalPages={q.data.totalPages} total={q.data.total} limit={q.data.limit} onPageChange={(p) => set({ page: p })} className="border-t border-slate-100" />
          </div>
        )}
      </Card>
      <ConfirmDialog
        open={Boolean(revoke)}
        tone="danger"
        title="Revoke this invite?"
        description={revoke ? `The link sent to ${revoke.businessName} stops working right away.` : undefined}
        confirmLabel="Revoke invite"
        loading={revokeM.isPending}
        onConfirm={() => revokeM.mutate({})}
        onCancel={() => setRevoke(null)}
      />
    </>
  );
}

const apiGetInvites = (params: Record<string, string | number | undefined>) => apiGet<InvitesResponse>("/api/admin/invites", params);
