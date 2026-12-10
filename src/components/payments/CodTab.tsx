"use client";

import { AlertTriangle, Banknote, CheckCircle2, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, ErrorState, Field, Modal, ResponsiveTable, StatCard, Textarea, useToast, type Column } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate, formatRs } from "@/services/orders/format";
import type { LedgerEntryDTO, RemittanceDTO, RemittanceLineDTO } from "@/types/payments";

import { FormAlert } from "../settings/formBits";

import { useCodCollections, useRemittances, useResolveLine } from "./hooks";
import { REMITTANCE_RESULT, courierLabel } from "./labels";

function daysFromNow(iso: string | null): number | null {
  if (!iso) return null;
  return Math.round((new Date(iso).getTime() - Date.now()) / 86400_000);
}

function DueText({ p }: { p: LedgerEntryDTO }) {
  const d = daysFromNow(p.dueAt);
  if (d === null) return <span className="text-slate-400">—</span>;
  if (p.overdue) {
    const late = Math.max(1, Math.abs(d));
    return <span className="font-semibold text-red-600">{late} day{late === 1 ? "" : "s"} late</span>;
  }
  return <span className="text-slate-600">{d <= 0 ? "Today" : `${formatDate(p.dueAt)}`}</span>;
}

const parcelColumns: Column<LedgerEntryDTO>[] = [
  {
    key: "order",
    header: "Order",
    primary: true,
    cell: (p) => <span className="font-semibold text-slate-900">{p.orderNumber ?? p.trackingNumber ?? "Parcel"}</span>,
  },
  { key: "courier", header: "Courier", primary: true, cell: (p) => <span className="text-slate-500 md:text-slate-700">{courierLabel(p.courier)}{p.trackingNumber ? <span className="text-slate-400"> · {p.trackingNumber}</span> : null}</span> },
  { key: "due", header: "Payout due", cell: (p) => <DueText p={p} /> },
  { key: "amount", header: "Amount", align: "right", hideOnMobile: true, cell: (p) => <span className="font-semibold tabular-nums text-slate-900">{formatRs(p.outstanding)}{p.settledAmount > 0 && <span className="block text-xs font-normal text-slate-500">{formatRs(p.settledAmount)} paid</span>}</span> },
];

function ResolveModal({ remittance, line, onClose }: { remittance: RemittanceDTO; line: RemittanceLineDTO; onClose: () => void }) {
  const toast = useToast();
  const resolve = useResolveLine();
  const [note, setNote] = useState("");
  const [writeOff, setWriteOff] = useState(false);
  const owed = line.expected - line.received;
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      dismissible={!resolve.isPending}
      title="Mark as sorted?"
      description={`${line.orderNumber ?? line.trackingNumber ?? "Parcel"} · ${REMITTANCE_RESULT[line.result].label} by ${courierLabel(remittance.courier)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={resolve.isPending}>
            Cancel
          </Button>
          <Button
            loading={resolve.isPending}
            disabled={note.trim().length < 2}
            onClick={() =>
              resolve.mutate({ id: remittance.id, lineId: line.id, resolution: note.trim(), writeOff }, { onSuccess: () => (toast.success("Marked as sorted"), onClose()) })
            }
          >
            Mark as sorted
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="What happened?" hint='e.g. "Courier will pay in next batch" or "Deducted for damage".'>
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} data-autofocus />
        </Field>
        {(line.result === "short" || line.result === "missing") && owed > 0 && (
          <Checkbox checked={writeOff} onChange={(e) => setWriteOff(e.target.checked)} label={`Stop expecting the other ${formatRs(owed)}`} description="Leave unticked if the courier will still pay it." />
        )}
        <FormAlert error={resolve.error} />
      </div>
    </Modal>
  );
}

function FollowUps() {
  const query = useRemittances({ open: true });
  const [resolving, setResolving] = useState<{ remittance: RemittanceDTO; line: RemittanceLineDTO } | null>(null);
  const open = (query.data?.items ?? []).flatMap((r) => r.lines.filter((l) => !l.resolved).map((line) => ({ remittance: r, line })));
  if (!open.length) return null;
  return (
    <Card className="border-amber-200">
      <CardHeader title="Needs follow-up" description="Differences between what couriers paid and what you expected." action={<Badge tone="amber">{open.length}</Badge>} />
      <ul className="divide-y divide-slate-100">
        {open.map(({ remittance, line }) => (
          <li key={line.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                {line.orderNumber ?? line.trackingNumber ?? "Parcel"}
                <Badge tone={REMITTANCE_RESULT[line.result].tone}>{REMITTANCE_RESULT[line.result].label}</Badge>
              </p>
              <p className="truncate text-slate-500">
                {courierLabel(remittance.courier)} · {formatDate(`${remittance.remittedAt}T12:00:00+05:00`)}
              </p>
              <p className="text-slate-500">
                Expected {formatRs(line.expected)} · paid {formatRs(line.received)}
              </p>
            </div>
            <span className={cn("hidden shrink-0 text-sm font-semibold tabular-nums sm:block", line.difference < 0 ? "text-red-600" : "text-blue-700")}>
              {line.difference < 0 ? "−" : "+"} {formatRs(Math.abs(line.difference))}
            </span>
            <Button size="sm" variant="secondary" onClick={() => setResolving({ remittance, line })}>
              Sorted
            </Button>
          </li>
        ))}
      </ul>
      {resolving && <ResolveModal remittance={resolving.remittance} line={resolving.line} onClose={() => setResolving(null)} />}
    </Card>
  );
}

function RecentRemittances() {
  const query = useRemittances({});
  const items = query.data?.items ?? [];
  if (!items.length) return null;
  return (
    <Card>
      <CardHeader title="Courier payments received" />
      <ul className="divide-y divide-slate-100">
        {items.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">
                {courierLabel(r.courier)} <span className="font-normal text-slate-500">· {formatDate(`${r.remittedAt}T12:00:00+05:00`)}</span>
              </p>
              <p className="truncate text-slate-500">
                {((n) => `${n} parcel${n === 1 ? "" : "s"}`)(r.lines.filter((l) => l.received > 0).length)}{r.reference ? ` · ${r.reference}` : ""}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-semibold tabular-nums text-slate-900">{formatRs(r.amount)}</p>
              {r.openIssues > 0 ? <Badge tone="amber">{r.openIssues} to sort</Badge> : <Badge tone="green">Matched</Badge>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function CodTab({ onRecord }: { onRecord: () => void }) {
  const router = useRouter();
  const query = useCodCollections();
  const [lateOnly, setLateOnly] = useState(false);
  const d = query.data;
  const rows = d ? (lateOnly ? d.items.filter((i) => i.overdue) : d.items) : undefined;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard label="With couriers" value={formatRs(d?.totals.outstanding)} icon={Banknote} tone="amber" loading={!d} hint={d ? `${d.totals.parcels} parcel${d.totals.parcels === 1 ? "" : "s"}` : undefined} />
        <StatCard label="Late" value={formatRs(d?.totals.overdueAmount)} icon={AlertTriangle} tone="red" loading={!d} hint={d ? (d.totals.overdueParcels ? `${d.totals.overdueParcels} past payout date` : "Nothing late") : undefined} />
      </div>

      {d && d.couriers.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {d.couriers.map((c) => (
            <Card key={c.courier ?? "none"} className={cn("p-4", c.overdueAmount > 0 && "border-red-200")}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-base font-bold text-slate-900">{c.courierName}</p>
                  <p className="text-xs text-slate-500">{c.payoutCycleDays ? `Pays within ${c.payoutCycleDays} days of delivery` : "No payout cycle"}</p>
                </div>
                <p className="text-lg font-extrabold tabular-nums text-slate-900">{formatRs(c.outstanding)}</p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <Badge tone="gray">{c.parcels} parcel{c.parcels === 1 ? "" : "s"}</Badge>
                {c.overdueAmount > 0 ? (
                  <Badge tone="red" dot>
                    {formatRs(c.overdueAmount)} late
                  </Badge>
                ) : (
                  <Badge tone="green" dot>
                    On time
                  </Badge>
                )}
                {c.nextDueAt && (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Clock size={12} aria-hidden /> next {formatDate(c.nextDueAt)}
                  </span>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <FollowUps />

      <Card>
        <CardHeader
          title="Parcels waiting for COD"
          description="Delivered cash-on-delivery parcels the courier hasn't paid you for yet."
          action={
            d && d.totals.overdueParcels > 0 ? (
              <Button size="sm" variant={lateOnly ? "primary" : "secondary"} onClick={() => setLateOnly((v) => !v)}>
                {lateOnly ? "Show all" : `Late only (${d.totals.overdueParcels})`}
              </Button>
            ) : undefined
          }
        />
        {query.error && !d ? (
          <ErrorState onRetry={() => void query.refetch()} />
        ) : (
          <ResponsiveTable
            columns={parcelColumns}
            rows={rows}
            loading={query.isLoading}
            getRowKey={(p) => p.id}
            onRowClick={(p) => p.orderId && router.push(`/dashboard/orders/${p.orderId}`)}
            mobileAside={(p) => <span className={cn("text-sm font-semibold tabular-nums", p.overdue ? "text-red-600" : "text-slate-900")}>{formatRs(p.outstanding)}</span>}
            empty={<EmptyState icon={CheckCircle2} title="No COD waiting" description="When a courier delivers a cash-on-delivery parcel, it shows here until they pay you." action={<Button variant="secondary" onClick={onRecord}>Record courier payment</Button>} />}
            caption="COD parcels"
          />
        )}
      </Card>

      <RecentRemittances />
    </div>
  );
}
