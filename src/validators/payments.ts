/**
 * Payment, ledger and COD remittance input schemas (shared by the API and the dashboard forms).
 * Money is integer PKR.
 */
import { z } from "zod";

import { COURIERS } from "@/constants/couriers";
import { LEDGER_ENTRY_TYPES } from "@/constants/ledger";
import { isMethodOffered, METHOD_HIDDEN_MESSAGE, PAYMENT_METHODS, PAYMENT_RECORD_STATUSES } from "@/constants/payments";
import { normalizePhone } from "@/lib/phone";

// ---------------------------------------------------------------------------
// IBAN / wallet numbers
// ---------------------------------------------------------------------------

/** Removes spaces/dashes and upper-cases: "pk36 scbl 0000…" → "PK36SCBL0000…". */
export function compactIban(value: string): string {
  return value.replace(/[\s-]+/g, "").toUpperCase();
}

/**
 * Pakistani IBAN: 24 characters — `PK`, 2 check digits, 4-letter bank code, 16 account digits —
 * with a valid ISO 13616 mod-97 checksum.
 */
export function isValidPkIban(value: string): boolean {
  const iban = compactIban(value);
  if (!/^PK\d{2}[A-Z]{4}\d{16}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const digits = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of digits) remainder = (remainder * 10 + Number(d)) % 97;
  }
  return remainder === 1;
}

/** "PK36 SCBL 0000 0011 2345 6702" for display. */
export function formatIban(value: string | null | undefined): string {
  return value ? compactIban(value).replace(/(.{4})/g, "$1 ").trim() : "";
}

/** A Pakistani mobile wallet number (03XX XXXXXXX) as E.164, or null. */
export function normalizeWalletNumber(value: string | null | undefined): string | null {
  const e164 = normalizePhone(value ?? "");
  return e164 && /^\+923\d{9}$/.test(e164) ? e164 : null;
}

// ---------------------------------------------------------------------------
// Seller payment settings
// ---------------------------------------------------------------------------

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .nullish()
    .transform((v) => v || null);

const walletSchema = z.object({
  enabled: z.boolean(),
  accountTitle: optionalText(100),
  accountNumber: optionalText(20),
  useGateway: z.boolean().default(false),
});

export const paymentSettingsSchema = z
  .object({
    cod: z.object({ enabled: z.boolean() }),
    jazzcash: walletSchema,
    easypaisa: walletSchema,
    bankTransfer: z.object({
      enabled: z.boolean(),
      bankName: optionalText(100),
      accountTitle: optionalText(100),
      iban: optionalText(40),
      accountNumber: optionalText(40),
    }),
    card: z.object({ enabled: z.boolean() }).default({ enabled: false }),
    instructions: optionalText(300),
  })
  .superRefine((s, ctx) => {
    for (const key of ["jazzcash", "easypaisa"] as const) {
      const w = s[key];
      if (w.accountNumber && !normalizeWalletNumber(w.accountNumber)) {
        ctx.addIssue({ code: "custom", path: [key, "accountNumber"], message: "Enter a mobile number like 0300 1234567" });
      }
      // Manual transfers need somewhere to send the money (the online checkout doesn't).
      if (w.enabled && !w.useGateway) {
        if (!w.accountNumber) ctx.addIssue({ code: "custom", path: [key, "accountNumber"], message: "Enter the wallet number customers send money to" });
        if (!w.accountTitle) ctx.addIssue({ code: "custom", path: [key, "accountTitle"], message: "Enter the name on the account" });
      }
    }
    const b = s.bankTransfer;
    if (b.iban && !isValidPkIban(b.iban)) {
      ctx.addIssue({ code: "custom", path: ["bankTransfer", "iban"], message: "Enter a valid Pakistani IBAN (24 characters, starts with PK)" });
    }
    if (b.enabled) {
      if (!b.bankName) ctx.addIssue({ code: "custom", path: ["bankTransfer", "bankName"], message: "Enter your bank's name" });
      if (!b.accountTitle) ctx.addIssue({ code: "custom", path: ["bankTransfer", "accountTitle"], message: "Enter the name on the account" });
      if (!b.iban) ctx.addIssue({ code: "custom", path: ["bankTransfer", "iban"], message: "Enter your IBAN" });
    }
    if (!s.cod.enabled && !s.jazzcash.enabled && !(s.easypaisa.enabled && isMethodOffered("easypaisa")) && !s.bankTransfer.enabled && !s.card.enabled) {
      ctx.addIssue({ code: "custom", path: ["cod", "enabled"], message: "Keep at least one way for customers to pay" });
    }
  })
  .transform((s) => ({
    ...s,
    jazzcash: { ...s.jazzcash, accountNumber: normalizeWalletNumber(s.jazzcash.accountNumber) },
    easypaisa: { ...s.easypaisa, accountNumber: normalizeWalletNumber(s.easypaisa.accountNumber) },
    bankTransfer: { ...s.bankTransfer, iban: s.bankTransfer.iban ? compactIban(s.bankTransfer.iban) : null },
  }));
export type PaymentSettingsInput = z.input<typeof paymentSettingsSchema>;
export type PaymentSettingsValues = z.output<typeof paymentSettingsSchema>;

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

const amountSchema = z.coerce
  .number({ message: "Enter an amount" })
  .int("Enter a whole number of rupees")
  .min(1, "Amount must be at least Rs 1")
  .max(10_000_000, "That amount looks too large");

export const MANUAL_TRANSFER_METHODS = ["bank_transfer", "jazzcash", "easypaisa"] as const;
export type ManualTransferMethod = (typeof MANUAL_TRANSFER_METHODS)[number];

/** Public proof upload (multipart fields besides `file`). */
export const proofUploadSchema = z.object({
  method: z.enum(MANUAL_TRANSFER_METHODS, { message: "Choose how you paid" }).refine(isMethodOffered, METHOD_HIDDEN_MESSAGE),
  amount: amountSchema,
  reference: optionalText(60),
  senderName: optionalText(80),
});
export type ProofUploadInput = z.infer<typeof proofUploadSchema>;

export const GATEWAY_METHODS = ["jazzcash", "easypaisa", "stripe"] as const;
export type GatewayMethod = (typeof GATEWAY_METHODS)[number];

export const checkoutSchema = z.object({ method: z.enum(GATEWAY_METHODS, { message: "Choose a payment method" }).refine(isMethodOffered, METHOD_HIDDEN_MESSAGE) });

export const approvePaymentSchema = z.object({
  /** Amount actually received; defaults to what the customer entered. */
  amount: amountSchema.optional(),
  note: optionalText(300),
});
export type ApprovePaymentInput = z.infer<typeof approvePaymentSchema>;

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3, "Tell the customer why (e.g. \"No money received\")").max(300, "Keep it under 300 characters"),
});

/** "Mark as paid" on the order screen. `cash` is money the seller collected in person. */
export const MARK_PAID_METHODS = ["cash", "bank_transfer", "jazzcash", "easypaisa"] as const;
export type MarkPaidMethod = (typeof MARK_PAID_METHODS)[number];

export const markPaidSchema = z.object({
  amount: amountSchema,
  method: z.enum(MARK_PAID_METHODS, { message: "Choose how you were paid" }).refine(isMethodOffered, METHOD_HIDDEN_MESSAGE),
  reference: optionalText(80),
});
export type MarkPaidInput = z.infer<typeof markPaidSchema>;

export const paymentListQuerySchema = z.object({
  status: z.enum(PAYMENT_RECORD_STATUSES).optional(),
  method: z.enum(PAYMENT_METHODS).optional(),
  orderId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------------------------------------------------------------------------
// Ledger
// ---------------------------------------------------------------------------

const dateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31");

export const ledgerQuerySchema = z.object({
  type: z.union([z.enum(LEDGER_ENTRY_TYPES), z.array(z.enum(LEDGER_ENTRY_TYPES))]).optional(),
  direction: z.enum(["credit", "debit"]).optional(),
  status: z.enum(["pending", "settled", "cancelled"]).optional(),
  courier: z.enum(COURIERS).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  search: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type LedgerQuery = z.infer<typeof ledgerQuerySchema>;

export const summaryQuerySchema = z.object({ from: dateString.optional(), to: dateString.optional() });

export const codQuerySchema = z.object({
  courier: z.enum(COURIERS).optional(),
  overdue: z
    .enum(["1", "0", "true", "false"])
    .optional()
    .transform((v) => v === "1" || v === "true"),
});

const remittanceLineSchema = z.object({
  ledgerEntryId: z.string().regex(/^[0-9a-f]{24}$/i, "Unknown parcel"),
  amount: z.coerce.number().int("Whole rupees only").min(0, "Can't be negative"),
});

export const statementRowSchema = z.object({
  trackingNumber: z.string().trim().min(1).max(60),
  amount: z.number().int().min(0),
});
export type StatementRow = z.infer<typeof statementRowSchema>;

export const remittanceSchema = z
  .object({
    courier: z.enum(COURIERS, { message: "Choose the courier" }),
    remittedAt: dateString,
    reference: optionalText(120),
    /** Total the courier says it paid (optional cross-check). */
    amount: z.coerce.number().int().min(0).optional(),
    /** Pick parcels by hand… */
    lines: z.array(remittanceLineSchema).max(500).optional(),
    /** …or paste / upload the courier's statement (CSV with tracking number + amount). */
    csv: z.string().max(500_000, "That file is too big (max 500 KB)").optional(),
  })
  .refine((v) => (v.lines?.length ?? 0) > 0 || Boolean(v.csv?.trim()), { message: "Pick the parcels paid, or upload the courier's statement", path: ["lines"] });
export type RemittanceInput = z.infer<typeof remittanceSchema>;

export const resolveLineSchema = z.object({
  lineId: z.string().regex(/^[0-9a-f]{24}$/i),
  resolution: z.string().trim().min(2, "Add a short note").max(300),
  /** For short / missing lines: stop expecting the rest of the money. */
  writeOff: z.boolean().default(false),
});
