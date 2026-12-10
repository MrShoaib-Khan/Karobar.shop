"use client";

import { ArrowLeftRight, Ban, FileText, HandCoins, History, LogIn, MessageSquare, Pencil, Receipt, StickyNote, UserPlus } from "lucide-react";
import Link from "next/link";

import { humanize } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AuditDTO } from "@/services/admin/activity";
import { PLAN_FIELD_LABELS, paymentMethodLabel } from "@/services/billing/labels";

import { formatDateTime, formatRs } from "./lib";

const MONEY = new Set(["amount", "total", "monthlyFee", "aiFeePerOrder", "amountPaid"]);
const PCT = new Set(["commissionPercent", "shippingMarkupPercent"]);
const HIDDEN = new Set(["inviteId", "chargeId", "invoiceId", "before", "after", "version"]);

function fmt(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number" && MONEY.has(key)) return formatRs(v);
  if (typeof v === "number" && PCT.has(key)) return `${v}%`;
  if (key === "method") return paymentMethodLabel(String(v));
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return formatDateTime(v);
  if (Array.isArray(v)) return v.join(", ") || "—";
  if (typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${PLAN_FIELD_LABELS[k] ?? humanize(k)} ${fmt(k, x)}`).join(", ");
  return String(v);
}

const KEY_LABELS: Record<string, string> = { sms: "SMS", email: "Email", email_sent: "Email", text: "Message", periodKey: "Month", invoiceNumber: "Invoice", businessName: "Business", effectiveFrom: "Starts", applyNow: "Applied now", note: "Reason" };
const label = (k: string) => KEY_LABELS[k] ?? PLAN_FIELD_LABELS[k] ?? humanize(k.replace(/([a-z])([A-Z])/g, "$1 $2"));

/** Human lines for an audit entry: changed fields as "from → to", then the other details. */
export function detailLines(details: Record<string, unknown> | null): { key: string; text: string; change?: [string, string] }[] {
  if (!details) return [];
  const out: { key: string; text: string; change?: [string, string] }[] = [];
  const before = (details.before ?? null) as Record<string, unknown> | null;
  const after = (details.after ?? null) as Record<string, unknown> | null;
  if (before && after && typeof before === "object" && typeof after === "object") {
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (JSON.stringify(before[k]) === JSON.stringify(after[k])) continue;
      out.push({ key: k, text: label(k), change: [fmt(k, before[k]), fmt(k, after[k])] });
    }
  }
  for (const [k, v] of Object.entries(details)) {
    if (HIDDEN.has(k) || v === null || v === undefined || v === "" || v === "skipped") continue;
    out.push({ key: k, text: `${label(k)}: ${fmt(k, v)}` });
  }
  return out;
}

const ICONS: Record<string, typeof History> = {
  impersonation: LogIn,
  invite: UserPlus,
  plan: Pencil,
  charge: HandCoins,
  invoice: Receipt,
  billing: FileText,
  "seller.message": MessageSquare,
  "seller.note": StickyNote,
  "seller.suspend": Ban,
};

export function ActivityItem({ a, showSeller = true }: { a: AuditDTO; showSeller?: boolean }) {
  const Icon = ICONS[a.action] ?? ICONS[a.action.split(".")[0]] ?? (a.action.startsWith("impersonation") ? ArrowLeftRight : History);
  const lines = detailLines(a.details);
  return (
    <li className="flex gap-3 px-4 py-3.5 sm:px-5">
      <span className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", a.action.startsWith("impersonation") ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700")}>
        <Icon size={17} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-900">
          <span className="font-semibold">{a.label}</span>
          {showSeller && a.seller && (
            <>
              {" · "}
              <Link href={`/admin/sellers/${a.seller.id}`} className="font-medium text-emerald-700 hover:underline">
                {a.seller.businessName}
              </Link>
            </>
          )}
        </p>
        {lines.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
            {lines.slice(0, 8).map((l) => (
              <li key={l.key} className="break-words">
                {l.change ? (
                  <>
                    {l.text}: <span className="text-slate-400 line-through decoration-slate-300">{l.change[0]}</span> → <span className="font-semibold text-slate-800">{l.change[1]}</span>
                  </>
                ) : (
                  l.text
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-slate-400">
          {a.adminName} · {formatDateTime(a.at)}
        </p>
      </div>
    </li>
  );
}
