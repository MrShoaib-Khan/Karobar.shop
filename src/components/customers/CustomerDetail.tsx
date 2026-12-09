"use client";

import { ArrowLeft, Ban, CalendarDays, Mail, MapPin, MessageCircle, Pencil, Phone, Plus, SearchX, ShieldCheck, ShoppingBag, Wallet } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  ResponsiveTable,
  SkeletonText,
  StatCard,
  StatusBadge,
  Textarea,
  useToast,
  type Column,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { isApiError } from "@/lib/fetcher";
import { addressLine, displayPhone, formatDate, formatDateTime, formatRs } from "@/services/orders/format";
import type { CustomerDTO } from "@/types/customer";
import type { OrderSummaryDTO } from "@/types/order";

import CustomerFormModal from "./CustomerFormModal";
import { useBlockCustomer, useCustomer } from "./hooks";
import SegmentBadge, { SEGMENT_HINTS } from "./SegmentBadge";

const orderColumns: Column<OrderSummaryDTO>[] = [
  { key: "number", header: "Order", primary: true, cell: (o) => <span className="font-semibold text-slate-900">{o.orderNumber}</span> },
  { key: "date", header: "Date", primary: true, cell: (o) => <span className="text-slate-500 md:text-slate-700">{formatDateTime(o.createdAt)}</span> },
  { key: "items", header: "Items", hideOnMobile: true, cell: (o) => o.itemsCount },
  { key: "total", header: "Total", align: "right", cell: (o) => <span className="font-semibold text-slate-900">{formatRs(o.total)}</span> },
  { key: "status", header: "Status", hideOnMobile: true, cell: (o) => <StatusBadge status={o.status} /> },
];

function riskTone(score: number) {
  if (score >= 60) return { label: "High risk", bar: "bg-red-500", text: "text-red-700" };
  if (score >= 30) return { label: "Medium risk", bar: "bg-amber-500", text: "text-amber-700" };
  return { label: "Low risk", bar: "bg-emerald-500", text: "text-emerald-700" };
}

export default function CustomerDetail() {
  const { id } = useParams<{ id: string }>();
  const query = useCustomer(id);

  if (query.isLoading) {
    return (
      <Card className="p-5">
        <SkeletonText lines={6} />
      </Card>
    );
  }
  if (query.error || !query.data) {
    const missing = isApiError(query.error) && query.error.status === 404;
    return (
      <Card>
        {missing ? (
          <EmptyState
            icon={SearchX}
            title="Customer not found"
            action={
              <ButtonLink href="/dashboard/customers" variant="secondary">
                Back to customers
              </ButtonLink>
            }
          />
        ) : (
          <ErrorState onRetry={() => void query.refetch()} />
        )}
      </Card>
    );
  }
  return <CustomerView customer={query.data.customer} orders={query.data.orders} />;
}

function CustomerView({ customer, orders }: { customer: CustomerDTO; orders: OrderSummaryDTO[] }) {
  const router = useRouter();
  const toast = useToast();
  const block = useBlockCustomer(customer.id);
  const [editing, setEditing] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();
  const risk = riskTone(customer.riskScore);

  const toggleBlock = () => {
    if (!customer.isBlocked && !reason.trim()) return setReasonError("Tell us why you're blocking this customer");
    block.mutate(customer.isBlocked ? { blocked: false } : { blocked: true, reason: reason.trim() }, {
      onSuccess: (c) => {
        toast.success(c.isBlocked ? `${c.name} blocked` : `${c.name} unblocked`);
        setBlocking(false);
        setReason("");
        setReasonError(undefined);
      },
      onError: (e) => toast.error(isApiError(e) ? e.message : "Couldn't update the customer"),
    });
  };

  return (
    <>
      <PageHeader
        backLink={
          <Link href="/dashboard/customers" className="-my-3 inline-flex min-h-11 items-center gap-1 pr-3 font-semibold text-emerald-700 hover:text-emerald-800">
            <ArrowLeft size={16} aria-hidden /> Customers
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-words">{customer.name}</span>
            <SegmentBadge segment={customer.segment} />
            {customer.isBlocked && <Badge tone="red">Blocked</Badge>}
          </span>
        }
        description={`Customer since ${formatDate(customer.createdAt)} · ${SEGMENT_HINTS[customer.segment]}`}
        actions={
          <>
            <Button variant="secondary" icon={<Pencil size={16} aria-hidden />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button
              variant="ghost"
              className={customer.isBlocked ? "" : "text-red-600 hover:bg-red-50 hover:text-red-700"}
              icon={customer.isBlocked ? <ShieldCheck size={16} aria-hidden /> : <Ban size={16} aria-hidden />}
              onClick={() => setBlocking(true)}
            >
              {customer.isBlocked ? "Unblock" : "Block"}
            </Button>
            {!customer.isBlocked && customer.phone && (
              <ButtonLink href={`/dashboard/orders/new?phone=${encodeURIComponent(customer.phone)}`} icon={<Plus size={18} aria-hidden />}>
                New order
              </ButtonLink>
            )}
          </>
        }
      />

      {customer.isBlocked && (
        <div role="status" className="mb-4 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm">
          <Ban size={18} className="mt-0.5 shrink-0 text-red-600" aria-hidden />
          <p className="text-red-800">
            <span className="font-semibold">New orders from this customer are refused.</span>
            {customer.blockedReason ? ` Reason: ${customer.blockedReason}.` : ""}
            {customer.blockedAt ? ` Blocked ${formatDate(customer.blockedAt)}.` : ""}
          </p>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Orders" value={customer.stats.ordersCount} icon={ShoppingBag} tone="blue" hint={`${customer.stats.deliveredCount} delivered`} />
        <StatCard label="Spent" value={formatRs(customer.stats.totalSpent)} icon={Wallet} tone="green" hint="Delivered orders" />
        <StatCard label="Avg. order" value={customer.stats.averageOrderValue ? formatRs(customer.stats.averageOrderValue) : "—"} icon={Wallet} tone="violet" />
        <StatCard label="Last order" value={customer.stats.lastOrderAt ? formatDate(customer.stats.lastOrderAt) : "—"} icon={CalendarDays} tone="amber" className="[&_p.text-2xl]:text-xl" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
        <Card className="min-w-0 overflow-hidden lg:col-span-2">
          <CardHeader title="Order history" description={orders.length ? `${orders.length} most recent` : undefined} />
          <ResponsiveTable
            columns={orderColumns}
            rows={orders}
            getRowKey={(o) => o.id}
            onRowClick={(o) => router.push(`/dashboard/orders/${o.id}`)}
            mobileAside={(o) => <StatusBadge status={o.status} />}
            caption="Order history"
            empty={<EmptyState icon={ShoppingBag} title="No orders yet" description="Orders for this customer will show here." />}
          />
        </Card>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Contact" />
            <CardBody className="space-y-3 text-sm">
              {customer.phone && (
                <div className="flex flex-wrap gap-2">
                  <a href={`tel:${customer.phone}`} className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 font-medium text-slate-700 hover:bg-slate-50">
                    <Phone size={16} aria-hidden /> {displayPhone(customer.phone)}
                  </a>
                  <a
                    href={`https://wa.me/${customer.phone.replace(/^\+/, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle size={16} aria-hidden /> WhatsApp
                  </a>
                </div>
              )}
              {customer.email && (
                <p className="flex items-center gap-2 break-all text-slate-600">
                  <Mail size={16} className="shrink-0" aria-hidden /> {customer.email}
                </p>
              )}
              {customer.addresses.length > 0 ? (
                <ul className="space-y-2 border-t border-slate-100 pt-3">
                  {customer.addresses.map((a, i) => (
                    <li key={i} className="flex items-start gap-2 text-slate-700">
                      <MapPin size={16} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
                      <span>
                        {addressLine(a)}
                        {a.landmark ? <span className="block text-xs text-slate-500">Landmark: {a.landmark}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">No saved address yet.</p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Risk" description="From cancellations, refused parcels and returns." />
            <CardBody className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className={cn("text-sm font-semibold", risk.text)}>{risk.label}</span>
                <span className="text-sm font-bold tabular-nums text-slate-900">{customer.riskScore}/100</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={customer.riskScore} aria-label="Risk score">
                <div className={cn("h-full rounded-full", risk.bar)} style={{ width: `${Math.max(3, customer.riskScore)}%` }} />
              </div>
              <p className="text-xs text-slate-500">
                {customer.stats.cancelledCount} cancelled · {customer.stats.returnedCount} returned. Automatic scoring is coming soon.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Notes" />
            <CardBody>
              {customer.notes ? <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{customer.notes}</p> : <p className="text-sm text-slate-500">No notes. Use Edit to add one.</p>}
            </CardBody>
          </Card>
        </div>
      </div>

      {editing && <CustomerFormModal customer={customer} open onClose={() => setEditing(false)} />}

      <ConfirmDialog
        open={blocking}
        tone={customer.isBlocked ? "primary" : "danger"}
        title={customer.isBlocked ? `Unblock ${customer.name}?` : `Block ${customer.name}?`}
        description={
          customer.isBlocked
            ? "They'll be able to order again, from you and through your AI agent."
            : "New orders from this phone number will be refused, including through your AI agent. Existing orders are not changed."
        }
        confirmLabel={customer.isBlocked ? "Unblock" : "Block customer"}
        loading={block.isPending}
        onConfirm={toggleBlock}
        onCancel={() => {
          setBlocking(false);
          setReasonError(undefined);
        }}
      >
        {!customer.isBlocked && (
          <Field label="Reason" required error={reasonError} hint="e.g. Refused 3 parcels">
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          </Field>
        )}
      </ConfirmDialog>
    </>
  );
}
