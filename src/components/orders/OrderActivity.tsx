"use client";

import { ArrowRight, History } from "lucide-react";
import { useState } from "react";

import { Button, ErrorState, SkeletonText } from "@/components/ui";
import { STATUS_STYLES } from "@/components/ui/Badge";
import { COURIER_INFO, courierName, type Courier } from "@/constants/couriers";
import { ORDER_STATUS_LABELS, isOrderStatus } from "@/constants/orders";
import { formatDateTime, formatRs } from "@/services/orders/format";
import type { AuditEntryDTO } from "@/types/order";

import { useOrderAudit } from "./hooks";
import { AUDIT_ACTION_LABELS, AUDIT_FIELD_LABELS, actorLabel } from "./labels";

const MONEY_FIELDS = new Set(["shippingFee", "discount", "subtotal", "total"]);

function show(field: string, value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (MONEY_FIELDS.has(field) && typeof value === "number") return formatRs(value);
  if (field === "status" && isOrderStatus(value)) return ORDER_STATUS_LABELS[value];
  if (field === "courier" && typeof value === "string" && value in COURIER_INFO) return courierName(value as Courier);
  if (field === "paymentStatus" && typeof value === "string") return STATUS_STYLES[value]?.label ?? value;
  return String(value);
}

function Entry({ entry }: { entry: AuditEntryDTO }) {
  const changes = Object.entries(entry.changes ?? {});
  return (
    <li className="border-b border-slate-100 py-3 last:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-sm font-semibold text-slate-900">{AUDIT_ACTION_LABELS[entry.action] ?? entry.action}</p>
        <p className="text-xs text-slate-500">
          {actorLabel(entry.actor)} · {formatDateTime(entry.at)}
        </p>
      </div>
      {changes.length > 0 && (
        <dl className="mt-1.5 space-y-1">
          {changes.map(([field, change]) => (
            <div key={field} className="text-sm">
              <dt className="inline font-medium text-slate-600">{AUDIT_FIELD_LABELS[field] ?? field}: </dt>
              <dd className="inline break-words text-slate-700">
                <span className="text-slate-400 line-through decoration-slate-300">{show(field, change.from)}</span>
                <ArrowRight size={13} className="mx-1 inline text-slate-400" aria-label="changed to" />
                <span>{show(field, change.to)}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {entry.note && <p className="mt-1 break-words text-sm text-slate-600">{entry.note}</p>}
    </li>
  );
}

/** Audit log: every change with who/when and field-level from → to. */
export default function OrderActivity({ orderId }: { orderId: string }) {
  const audit = useOrderAudit(orderId);
  const [all, setAll] = useState(false);

  if (audit.isLoading) return <SkeletonText lines={4} />;
  if (audit.error) return <ErrorState title="Couldn't load activity" onRetry={() => void audit.refetch()} className="py-6" />;
  const entries = audit.data ?? [];
  if (!entries.length)
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <History size={16} aria-hidden /> No activity yet.
      </p>
    );

  const visible = all ? entries : entries.slice(0, 4);
  return (
    <div>
      <ul className="-my-3">
        {visible.map((e, i) => (
          <Entry key={`${e.at}-${i}`} entry={e} />
        ))}
      </ul>
      {entries.length > 4 && (
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => setAll((v) => !v)}>
          {all ? "Show less" : `Show all ${entries.length}`}
        </Button>
      )}
    </div>
  );
}
