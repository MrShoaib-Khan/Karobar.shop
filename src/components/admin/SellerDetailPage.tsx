"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowRight, Ban, CalendarClock, HandCoins, Mail, MessageSquare, MoreHorizontal, Pencil, Phone, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { fieldErr, FormAlert } from "@/components/settings/formBits";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  SkeletonText,
  StatCard,
  Tabs,
  TextInput,
  Textarea,
  humanize,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiGet } from "@/lib/fetcher";
import type { SellerDetailDTO } from "@/services/admin/sellers";
import { paymentMethodLabel, planSummary } from "@/services/billing/labels";
import { CHANNEL_LABELS, type ChannelType } from "@/constants/channels";
import { BUSINESS_CATEGORY_LABELS, type BusinessCategory } from "@/constants/users";

import { ActivityItem } from "./ActivityItem";
import { ChargeList } from "./ChargeList";
import { AddChargeDialog, ReasonDialog, useAdminAction } from "./dialogs";
import { InvoiceList } from "./InvoiceList";
import { SELLER_STATUS_BADGE, compactRs, displayPhone, formatDate, formatDateTime, formatRs, useSwitchInto } from "./lib";
import { SellerAvatar } from "./SellerAvatar";

type Tab = "overview" | "billing" | "activity";

function MessageDialog({ open, onClose, seller }: { open: boolean; onClose: () => void; seller: SellerDetailDTO["seller"] }) {
  const [text, setText] = useState("");
  const [sms, setSms] = useState(true);
  const [email, setEmail] = useState(false);
  const m = useAdminAction<Record<string, unknown>>(`/api/admin/sellers/${seller.id}/message`, "Message sent", () => {
    setText("");
    onClose();
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Message ${seller.businessName}`}
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate({ text, sms, email })}>
            Send
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Message" error={fieldErr(m.error, "text")} hint={`${text.length}/1000`} required>
          <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Assalam o Alaikum! Your December invoice is ready…" data-autofocus />
        </Field>
        <div className="grid sm:grid-cols-2">
          <Checkbox checked={sms} onChange={(e) => setSms(e.target.checked)} label="SMS" description={displayPhone(seller.phone)} />
          <Checkbox checked={email} disabled={!seller.email} onChange={(e) => setEmail(e.target.checked)} label="Email" description={seller.email ?? "No email on file"} />
        </div>
        <FormAlert error={m.error} fields={["text"]} />
      </div>
    </Modal>
  );
}

function DeleteDialog({ open, onClose, seller }: { open: boolean; onClose: () => void; seller: SellerDetailDTO["seller"] }) {
  const [name, setName] = useState("");
  const m = useAdminAction<{ confirmBusinessName: string }>(`/api/admin/sellers/${seller.id}/delete`, "Account data deleted", onClose);
  const matches = name.trim().toLowerCase() === seller.businessName.trim().toLowerCase();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Delete this account's personal data?"
      description="Their name, phone, email, address and every customer's details are erased. Orders, invoices and money records stay for accounting. This can't be undone."
      size="sm"
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant="danger" disabled={!matches} loading={m.isPending} onClick={() => m.mutate({ confirmBusinessName: name })}>
            Delete data
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={<>Type <span className="font-mono text-red-700">{seller.businessName}</span> to confirm</>} error={fieldErr(m.error, "confirmBusinessName")}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" data-autofocus />
        </Field>
        <FormAlert error={m.error} fields={["confirmBusinessName"]} />
      </div>
    </Modal>
  );
}

function MoreMenu({ items }: { items: { label: string; icon: typeof Pencil; onClick?: () => void; href?: string; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button variant="secondary" size="icon" aria-label="More actions" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal size={18} />
      </Button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-30 w-60 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-pop">
          {items.map((it) => {
            const Icon = it.icon;
            const cls = cn("flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm", it.danger ? "text-red-600 hover:bg-red-50" : "text-slate-700 hover:bg-slate-50");
            return it.href ? (
              <Link key={it.label} role="menuitem" href={it.href} className={cls}>
                <Icon size={16} aria-hidden /> {it.label}
              </Link>
            ) : (
              <button
                key={it.label}
                role="menuitem"
                type="button"
                className={cls}
                onClick={() => {
                  setOpen(false);
                  it.onClick?.();
                }}
              >
                <Icon size={16} aria-hidden /> {it.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-slate-900">{children}</dd>
    </div>
  );
}

function NotesCard({ sellerId, notes }: { sellerId: string; notes: SellerDetailDTO["notes"] }) {
  const [text, setText] = useState("");
  const m = useAdminAction<{ text: string }>(`/api/admin/sellers/${sellerId}/notes`, "Note saved", () => setText(""));
  return (
    <Card>
      <CardHeader title="Notes" description="Private — only admins see these." />
      <CardBody className="space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) m.mutate({ text });
          }}
        >
          <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Agreed Rs 1,500/month from Jan" aria-label="New note" maxLength={2000} />
          <Button type="submit" variant="secondary" loading={m.isPending} disabled={!text.trim()}>
            Add
          </Button>
        </form>
        {notes.length > 0 && (
          <ul className="space-y-2">
            {notes.map((n) => (
              <li key={n.id} className="rounded-xl bg-amber-50/70 px-3 py-2.5 text-sm text-slate-800">
                <p className="whitespace-pre-wrap break-words">{n.text}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {n.adminName} · {formatDateTime(n.at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

export default function SellerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState<Tab>("overview");
  const [dialog, setDialog] = useState<null | "message" | "charge" | "suspend" | "reactivate" | "reset" | "delete">(null);
  const q = useQuery({ queryKey: ["admin", "seller", id], queryFn: () => apiGet<SellerDetailDTO>(`/api/admin/sellers/${id}`) });
  const sw = useSwitchInto();
  const reactivate = useAdminAction<object>(`/api/admin/sellers/${id}/reactivate`, "Account reactivated", () => setDialog(null));
  const reset = useAdminAction<object>(`/api/admin/sellers/${id}/reset-onboarding`, "Setup will start again on their next visit", () => setDialog(null));

  const back = (
    <Link href="/admin/sellers" className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-800">
      <ArrowLeft size={15} aria-hidden /> Sellers
    </Link>
  );

  if (q.isLoading) {
    return (
      <>
        <div className="mb-3 text-sm">{back}</div>
        <Card className="p-5">
          <SkeletonText lines={6} />
        </Card>
      </>
    );
  }
  if (q.error || !q.data) {
    return (
      <>
        <div className="mb-3 text-sm">{back}</div>
        <Card>
          <ErrorState title="Couldn't load this seller" onRetry={() => void q.refetch()} />
        </Card>
      </>
    );
  }

  const d = q.data;
  const s = d.seller;
  const st = SELLER_STATUS_BADGE[s.status];
  const deleted = s.status === "deleted";
  const plan = d.plans.current;
  const sellerRef = { id: s.id, name: s.businessName };

  return (
    <>
      <div className="mb-3 text-sm">{back}</div>

      {/* Header */}
      <Card className="mb-4 overflow-visible">
        <div className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <SellerAvatar name={s.businessName} size="lg" />
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{s.businessName}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <Badge tone={st.tone} dot>
                  {st.label}
                </Badge>
                <Badge tone={plan?.planType === "custom" ? "violet" : "gray"}>{plan?.planType === "custom" ? "Custom plan" : "Free plan"}</Badge>
                {!s.onboarding.completed && !deleted && <Badge tone="blue">Setting up · {humanize(s.onboarding.step)}</Badge>}
                {s.invited && <Badge tone="teal">Invited</Badge>}
              </div>
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                <span>{s.fullName}</span>
                {!deleted && (
                  <a href={`tel:${s.phone}`} className="inline-flex items-center gap-1 hover:text-emerald-700">
                    <Phone size={13} aria-hidden /> {displayPhone(s.phone)}
                  </a>
                )}
                {s.email && (
                  <a href={`mailto:${s.email}`} className="inline-flex min-w-0 items-center gap-1 hover:text-emerald-700">
                    <Mail size={13} aria-hidden /> <span className="truncate">{s.email}</span>
                  </a>
                )}
                {s.city && <span>{s.city}</span>}
              </p>
            </div>
          </div>
          {!deleted && (
            <div className="flex items-center gap-2">
              {s.status === "active" ? (
                <Button size="lg" className="min-w-0 flex-1 px-3 lg:flex-none lg:px-5" loading={sw.isPending} onClick={() => sw.mutate(s.id)}>
                  Switch in <ArrowRight size={17} aria-hidden />
                </Button>
              ) : s.status === "suspended" ? (
                <Button size="lg" className="min-w-0 flex-1 px-3 lg:flex-none lg:px-5" onClick={() => setDialog("reactivate")}>
                  Reactivate
                </Button>
              ) : null}
              <Button variant="secondary" size="lg" className="min-w-0 flex-1 px-3 lg:flex-none lg:px-5" icon={<MessageSquare size={17} aria-hidden />} onClick={() => setDialog("message")}>
                Message
              </Button>
              <MoreMenu
                items={[
                  { label: "Add a charge", icon: HandCoins, onClick: () => setDialog("charge") },
                  { label: "Edit plan", icon: Pencil, href: `/admin/sellers/${s.id}/plan` },
                  { label: "Reset setup steps", icon: RotateCcw, onClick: () => setDialog("reset") },
                  s.status === "suspended" || s.status === "deletion_requested"
                    ? { label: "Reactivate account", icon: ShieldCheck, onClick: () => setDialog("reactivate") }
                    : { label: "Suspend account", icon: Ban, onClick: () => setDialog("suspend"), danger: true },
                  { label: "Delete account data", icon: Trash2, onClick: () => setDialog("delete"), danger: true },
                ]}
              />
            </div>
          )}
        </div>
        {(s.status === "suspended" || s.status === "deletion_requested" || deleted) && (
          <div className={cn("flex items-start gap-3 border-t px-4 py-3 text-sm sm:px-5", deleted ? "border-slate-100 bg-slate-50 text-slate-600" : "border-amber-200 bg-amber-50 text-amber-900")}>
            <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
            <p className="flex-1">
              {s.status === "suspended" && (
                <>
                  Suspended {formatDate(s.suspendedAt)} — they can&apos;t log in. {s.suspendedReason && <span className="text-amber-800">Reason: {s.suspendedReason}</span>}
                </>
              )}
              {s.status === "deletion_requested" && (
                <>
                  Asked to delete their account on {formatDate(s.deletionRequestedAt)}.{s.deletionReason ? ` “${s.deletionReason}”` : ""}
                </>
              )}
              {deleted && <>Personal data deleted on {formatDate(s.deletedAt)}. Financial records are kept.</>}
            </p>
            {s.status === "deletion_requested" && (
              <Button size="sm" variant="danger" onClick={() => setDialog("delete")}>
                Process
              </Button>
            )}
          </div>
        )}
      </Card>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard label="This month so far" value={formatRs(d.usage.estimate)} hint="on their next invoice" />
        <StatCard label="Balance due" value={formatRs(d.balance.outstanding)} tone={d.balance.overdue ? "red" : "green"} hint={d.balance.overdue ? <span className="font-semibold text-red-600">{formatRs(d.balance.overdue)} overdue</span> : "nothing overdue"} />
        <StatCard label="Orders · 30 days" value={d.usage.orders30d} hint={`${d.usage.allTimeOrders} all time`} />
        <StatCard label="Sales · all time" value={<span title={formatRs(d.usage.allTimeGmv)}>{compactRs(d.usage.allTimeGmv)}</span>} hint={`${d.usage.products} products`} />
      </div>

      <Tabs<Tab>
        items={[
          { value: "overview", label: "Overview" },
          { value: "billing", label: "Billing", count: d.invoices.filter((i) => i.balance > 0).length + d.charges.filter((c) => c.status === "pending" && !c.invoiceId).length || undefined },
          { value: "activity", label: "Activity" },
        ]}
        value={tab}
        onChange={setTab}
        bleed={false}
        className="mb-4"
        ariaLabel="Seller sections"
      />

      {tab === "overview" && (
        <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            <Card>
              <CardHeader
                title="Plan"
                description={plan ? `Version ${plan.version} · since ${formatDate(plan.validFrom)}${plan.validUntil ? ` · until ${formatDate(plan.validUntil)}` : ""}` : "No plan yet — Free by default"}
                action={
                  !deleted && (
                    <ButtonLink href={`/admin/sellers/${s.id}/plan`} variant="secondary" size="sm" icon={<Pencil size={14} aria-hidden />}>
                      Edit plan
                    </ButtonLink>
                  )
                }
              />
              <CardBody>
                <p className="text-[15px] font-semibold text-slate-900">{planSummary(plan, { showMarkup: true })}</p>
                {plan?.notes && <p className="mt-1 text-sm text-slate-500">{plan.notes}</p>}
                {d.plans.upcoming && (
                  <div className="mt-3 flex gap-2.5 rounded-xl bg-violet-50 px-3 py-2.5 text-sm text-violet-900">
                    <CalendarClock size={17} className="mt-0.5 shrink-0" aria-hidden />
                    <p>
                      From <strong>{formatDate(d.plans.upcoming.validFrom)}</strong>: {planSummary(d.plans.upcoming, { showMarkup: true })}
                    </p>
                  </div>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Usage this month" description="What the billing engine has counted so far" />
              <CardBody>
                <dl className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
                  {[
                    ["Delivered orders", d.usage.deliveredOrders],
                    ["Delivered value", formatRs(d.usage.deliveredValue)],
                    ["Free orders used", d.usage.freeOrders],
                    ["AI-booked orders", d.usage.aiOrders],
                    ["Parcels booked", d.usage.shipments],
                    ["Shipping margin", formatRs(d.usage.shippingMargin)],
                  ].map(([k, v]) => (
                    <div key={k as string} className="border-b border-slate-100 py-2.5">
                      <dt className="text-xs text-slate-500">{k}</dt>
                      <dd className="text-base font-bold text-slate-900">{v}</dd>
                    </div>
                  ))}
                </dl>
                {d.usage.lines.length > 0 ? (
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {d.usage.lines.map((l, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span className="min-w-0 text-slate-600">{l.description}</span>
                        <span className="shrink-0 font-semibold tabular-nums">{formatRs(l.amount)}</span>
                      </li>
                    ))}
                    <li className="flex justify-between gap-3 border-t border-slate-100 pt-2 font-bold">
                      <span>Invoice so far</span>
                      <span className="tabular-nums">{formatRs(d.usage.estimate)}</span>
                    </li>
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">Nothing to bill this month yet.</p>
                )}
              </CardBody>
            </Card>
          </div>

          <div className="space-y-4">
            <NotesCard sellerId={s.id} notes={d.notes} />
            <Card>
              <CardHeader title="Profile" />
              <CardBody>
                <dl className="divide-y divide-slate-100">
                  <Row label="Category">{s.category ? (BUSINESS_CATEGORY_LABELS[s.category as BusinessCategory] ?? s.category) : "—"}</Row>
                  <Row label="Address">{s.address || "—"}</Row>
                  <Row label="Setup">{s.onboarding.completed ? "Done" : `At “${humanize(s.onboarding.step)}”`}</Row>
                  <Row label="Channels">{d.usage.channels.length ? d.usage.channels.map((c) => `${CHANNEL_LABELS[c.type as ChannelType] ?? humanize(c.type)} (${c.status})`).join(", ") : "None"}</Row>
                  <Row label="Joined">{formatDate(s.createdAt)}</Row>
                  <Row label="Last login">{s.lastLoginAt ? formatDateTime(s.lastLoginAt) : "Never"}</Row>
                </dl>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {tab === "billing" && (
        <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-2">
          <Card>
            <CardHeader title="Invoices" description="Monthly bills from Karobar" />
            <InvoiceList invoices={d.invoices} />
          </Card>
          <div className="space-y-4">
            <Card>
              <CardHeader
                title="Charges"
                description="One-off and monthly"
                action={
                  !deleted && (
                    <Button size="sm" variant="secondary" icon={<HandCoins size={14} aria-hidden />} onClick={() => setDialog("charge")}>
                      Add charge
                    </Button>
                  )
                }
              />
              <ChargeList charges={d.charges} />
            </Card>
            <Card>
              <CardHeader title="Payments received" />
              {d.payments.length === 0 ? (
                <EmptyState title="No payments yet" />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {d.payments.map((p, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-slate-900">{p.what}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {formatDate(p.at)} · {paymentMethodLabel(p.method)}
                          {p.reference ? ` · ${p.reference}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 font-bold text-emerald-700">{formatRs(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === "activity" && (
        <Card>
          <CardHeader title="Admin activity" description="Every switch-in and change on this account" />
          {d.activity.length === 0 ? (
            <EmptyState title="No admin activity yet" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {d.activity.map((a) => (
                <ActivityItem key={a.id} a={a} showSeller={false} />
              ))}
            </ul>
          )}
        </Card>
      )}

      <MessageDialog open={dialog === "message"} onClose={() => setDialog(null)} seller={s} />
      <AddChargeDialog open={dialog === "charge"} onClose={() => setDialog(null)} seller={sellerRef} />
      <ReasonDialog
        open={dialog === "suspend"}
        onClose={() => setDialog(null)}
        title={`Suspend ${s.businessName}?`}
        description="They're logged out everywhere and can't log in or use the app until you reactivate the account."
        url={`/api/admin/sellers/${s.id}/suspend`}
        confirmLabel="Suspend account"
        success="Account suspended"
        tone="danger"
        label="Reason (only admins see this)"
        placeholder="e.g. Unpaid invoices since October"
      />
      <ConfirmDialog
        open={dialog === "reactivate"}
        title={`Reactivate ${s.businessName}?`}
        description={s.status === "deletion_requested" ? "This also cancels their deletion request. They can log in again right away." : "They can log in and use Karobar again right away."}
        confirmLabel="Reactivate"
        loading={reactivate.isPending}
        onConfirm={() => reactivate.mutate({})}
        onCancel={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === "reset"}
        title="Reset their setup steps?"
        description="Next time they open Karobar, the setup wizard starts again from the business name. Nothing is deleted."
        confirmLabel="Reset setup"
        loading={reset.isPending}
        onConfirm={() => reset.mutate({})}
        onCancel={() => setDialog(null)}
      />
      <DeleteDialog open={dialog === "delete"} onClose={() => setDialog(null)} seller={s} />
    </>
  );
}
