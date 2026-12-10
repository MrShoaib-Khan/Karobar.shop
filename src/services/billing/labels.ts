/** Labels shared by the admin console and the seller's "Plan & billing" (pure; client-safe). */
export const BILLING_PAYMENT_METHODS = ["jazzcash", "easypaisa", "bank_transfer", "cash", "payout_deduction"] as const;
export type BillingPaymentMethod = (typeof BILLING_PAYMENT_METHODS)[number];

export const BILLING_PAYMENT_METHOD_LABELS: Record<BillingPaymentMethod, string> = {
  jazzcash: "JazzCash",
  easypaisa: "EasyPaisa",
  bank_transfer: "Bank transfer",
  cash: "Cash",
  payout_deduction: "Deducted from COD payout",
};

export function paymentMethodLabel(method: string | null | undefined): string {
  if (!method) return "";
  return (BILLING_PAYMENT_METHOD_LABELS as Record<string, string>)[method] ?? method;
}

export const REVENUE_STREAMS = ["commission", "monthlyFee", "aiFee", "shippingMargin", "charges"] as const;
export type RevenueStream = (typeof REVENUE_STREAMS)[number];

export const REVENUE_STREAM_LABELS: Record<RevenueStream, string> = {
  commission: "Commission",
  monthlyFee: "Monthly fees",
  aiFee: "AI fees",
  shippingMargin: "Shipping margin",
  charges: "Manual charges",
};

export const PLAN_FIELD_LABELS: Record<string, string> = {
  planType: "Plan",
  commissionPercent: "Commission",
  monthlyFee: "Monthly fee",
  aiFeePerOrder: "AI fee per order",
  shippingMarkupPercent: "Shipping markup",
  freeOrdersPerMonth: "Free orders / month",
};

/** One-line plan summary: "2.5% · Rs 2,000/mo · Rs 5 per AI order". */
export function planSummary(p: { planType: string; commissionPercent: number; monthlyFee: number; aiFeePerOrder: number; shippingMarkupPercent?: number; freeOrdersPerMonth: number } | null | undefined, opts: { showMarkup?: boolean } = {}): string {
  if (!p || p.planType === "free") return "Free — Rs 0 everything";
  const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-US")}`;
  const parts = [
    p.commissionPercent ? `${p.commissionPercent}% commission` : null,
    p.monthlyFee ? `${rs(p.monthlyFee)}/month` : null,
    p.aiFeePerOrder ? `${rs(p.aiFeePerOrder)} per AI order` : null,
    opts.showMarkup && p.shippingMarkupPercent ? `${p.shippingMarkupPercent}% shipping markup` : null,
    p.freeOrdersPerMonth ? `first ${p.freeOrdersPerMonth} orders free` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Custom — Rs 0 so far";
}
