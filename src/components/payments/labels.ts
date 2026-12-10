import { COURIER_INFO, type Courier } from "@/constants/couriers";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/constants/payments";
import type { PaymentDTO } from "@/types/payments";

/** "Cash", "Bank transfer", "JazzCash (online)", "TCS (COD)"… */
export function paymentSourceLabel(p: Pick<PaymentDTO, "method" | "provider">): string {
  if (p.provider === "cash") return "Cash";
  if (p.method === "cod" && p.provider in COURIER_INFO) return `${COURIER_INFO[p.provider as Courier].name} (COD)`;
  const base = p.method === "bank_transfer" ? "Bank transfer" : PAYMENT_METHOD_LABELS[p.method as PaymentMethod];
  if (["mock", "jazzcash", "stripe", "easypaisa"].includes(p.provider) && p.method !== "stripe") return `${base} (online)`;
  return base;
}

export const RECORD_STATUS_LABEL: Record<string, string> = {
  pending: "Started",
  submitted: "To check",
  verified: "Received",
  rejected: "Rejected",
  failed: "Failed",
  refunded: "Refunded",
};

export const REMITTANCE_RESULT: Record<string, { label: string; tone: "green" | "amber" | "red" | "blue" | "violet" }> = {
  matched: { label: "Paid in full", tone: "green" },
  short: { label: "Paid less", tone: "amber" },
  over: { label: "Paid more", tone: "blue" },
  extra: { label: "Not expected", tone: "violet" },
  missing: { label: "Not paid", tone: "red" },
};

export function courierLabel(c: Courier | null | undefined): string {
  return c ? COURIER_INFO[c].name : "No courier";
}
