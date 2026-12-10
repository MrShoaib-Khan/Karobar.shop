"use client";

import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { Badge, Skeleton, type BadgeTone } from "@/components/ui";
import type { ClaimStatus } from "@/constants/claims";
import type { RefundStatus } from "@/constants/payments";
import type { ReturnStatus } from "@/constants/returns";
import { RISK_LEVEL_LABELS, type RiskLevel } from "@/constants/risk";
import { cn } from "@/lib/cn";
import type { RiskDTO } from "@/types/returns";

import { useCustomerRisk } from "./hooks";

const RETURN_STATUS: Record<ReturnStatus | "waiting_customer", { tone: BadgeTone; label: string }> = {
  requested: { tone: "amber", label: "Needs review" },
  waiting_customer: { tone: "blue", label: "Asked customer" },
  approved: { tone: "teal", label: "Approved" },
  partially_approved: { tone: "teal", label: "Partly approved" },
  rejected: { tone: "gray", label: "Rejected" },
  received: { tone: "blue", label: "Item received" },
  completed: { tone: "green", label: "Completed" },
  cancelled: { tone: "gray", label: "Cancelled" },
  escalated: { tone: "red", label: "With Karobar support" },
};

export function ReturnStatusBadge({ status, waitingForCustomer }: { status: ReturnStatus; waitingForCustomer?: boolean }) {
  const s = RETURN_STATUS[waitingForCustomer && status === "requested" ? "waiting_customer" : status];
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}

const REFUND_STATUS: Record<RefundStatus, { tone: BadgeTone; label: string }> = {
  pending: { tone: "amber", label: "To pay" },
  completed: { tone: "green", label: "Paid" },
  failed: { tone: "red", label: "Failed" },
  cancelled: { tone: "gray", label: "Cancelled" },
};

export function RefundStatusBadge({ status }: { status: RefundStatus }) {
  const s = REFUND_STATUS[status];
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}

const CLAIM_STATUS: Record<ClaimStatus, { tone: BadgeTone; label: string }> = {
  open: { tone: "amber", label: "Open" },
  filed: { tone: "blue", label: "Filed with courier" },
  reimbursed: { tone: "green", label: "Reimbursed" },
  rejected: { tone: "gray", label: "Rejected" },
};

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  const s = CLAIM_STATUS[status];
  return (
    <Badge tone={s.tone} dot>
      {s.label}
    </Badge>
  );
}

const RISK_TONE: Record<RiskLevel, { badge: BadgeTone; bar: string; text: string }> = {
  low: { badge: "green", bar: "bg-emerald-500", text: "text-emerald-700" },
  medium: { badge: "amber", bar: "bg-amber-500", text: "text-amber-700" },
  high: { badge: "red", bar: "bg-red-500", text: "text-red-700" },
};

export function RiskBadge({ risk, className }: { risk: Pick<RiskDTO, "level" | "score">; className?: string }) {
  return (
    <Badge tone={RISK_TONE[risk.level].badge} className={className}>
      {risk.level === "high" ? <ShieldAlert size={12} aria-hidden /> : <ShieldCheck size={12} aria-hidden />}
      {RISK_LEVEL_LABELS[risk.level]} · {risk.score}
    </Badge>
  );
}

/** Score meter + the reasons behind it. */
export function RiskSummary({ risk, compact = false }: { risk: RiskDTO; compact?: boolean }) {
  const tone = RISK_TONE[risk.level];
  const reasons = risk.reasons.filter((r) => r.points !== 0);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className={cn("text-sm font-semibold", tone.text)}>{RISK_LEVEL_LABELS[risk.level]}</span>
        <span className="text-sm font-bold tabular-nums text-slate-900">{risk.score}/100</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={risk.score} aria-label="Risk score">
        <div className={cn("h-full rounded-full", tone.bar)} style={{ width: `${Math.max(3, risk.score)}%` }} />
      </div>
      {reasons.length > 0 ? (
        <ul className={cn("space-y-1 text-sm", compact && "text-xs")}>
          {reasons.map((r) => (
            <li key={r.code} className="flex items-start justify-between gap-3">
              <span className="text-slate-700">{r.label}</span>
              <span className={cn("shrink-0 tabular-nums font-semibold", r.points > 0 ? "text-red-600" : "text-emerald-700")}>
                {r.points > 0 ? `+${r.points}` : r.points}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">No warning signs.</p>
      )}
    </div>
  );
}

/** Risk card body for the customer page (fetches the customer's risk). */
export function CustomerRisk({ customerId }: { customerId: string }) {
  const q = useCustomerRisk(customerId);
  if (q.isLoading) return <Skeleton className="h-16 w-full" />;
  if (!q.data) return <p className="text-sm text-slate-500">Couldn&apos;t load the risk score.</p>;
  return (
    <div className="space-y-3">
      <RiskSummary risk={q.data} />
      {q.data.level === "high" && !q.data.isBlocked && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">Ask for advance payment before sending cash-on-delivery orders, or block this customer if the orders are fake.</p>
      )}
    </div>
  );
}

/** Warning for the new-order screen when the phone belongs to a risky customer. */
export function RiskWarning({ customerId, name, score }: { customerId: string; name: string; score: number }) {
  const q = useCustomerRisk(customerId);
  const risk = q.data;
  if (!risk || risk.level === "low") return null;
  const high = risk.level === "high";
  return (
    <div role="alert" className={cn("flex items-start gap-3 rounded-xl border px-3.5 py-3", high ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50")}>
      <AlertTriangle size={20} className={cn("mt-0.5 shrink-0", high ? "text-red-600" : "text-amber-700")} aria-hidden />
      <div className="min-w-0 text-sm">
        <p className={cn("font-semibold", high ? "text-red-800" : "text-amber-900")}>
          {name} is {RISK_LEVEL_LABELS[risk.level].toLowerCase()} ({risk.score || score}/100)
        </p>
        <p className={high ? "text-red-700" : "text-amber-800"}>
          {risk.reasons
            .filter((r) => r.points > 0)
            .slice(0, 3)
            .map((r) => r.label)
            .join(" · ")}
          {high ? ". Consider asking for advance payment. " : ". "}
          <Link href={`/dashboard/customers/${customerId}`} className="font-semibold underline">
            View customer
          </Link>
        </p>
      </div>
    </div>
  );
}

/** "Rs 2,500" next to a small grey label, used in summaries. */
export function MoneyLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className={cn("tabular-nums", strong ? "font-bold text-slate-900" : "font-medium text-slate-800")}>{value}</span>
    </div>
  );
}
