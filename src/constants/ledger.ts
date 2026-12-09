/** Seller money ledger entry types (PLAN §3 / §4). */
export const LEDGER_ENTRY_TYPES = [
  "cod_expected",
  "cod_received",
  "prepaid_received",
  "return_charge",
  "shipping_charge",
  "weight_adjustment",
  "refund",
  "platform_fee",
  "claim",
  "payout",
  "adjustment",
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];

export const LEDGER_DIRECTIONS = ["credit", "debit"] as const;
export type LedgerDirection = (typeof LEDGER_DIRECTIONS)[number];

export const LEDGER_STATUSES = ["pending", "settled", "cancelled"] as const;
export type LedgerStatus = (typeof LEDGER_STATUSES)[number];

export const INVOICE_STATUSES = ["draft", "issued", "partially_paid", "paid", "overdue", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const CHARGE_STATUSES = ["pending", "paid", "waived", "cancelled"] as const;
export type ChargeStatus = (typeof CHARGE_STATUSES)[number];

export const PLAN_TYPES = ["free", "custom"] as const;
export type PlanType = (typeof PLAN_TYPES)[number];
