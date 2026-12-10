import { isMethodOffered } from "@/constants/payments";

/**
 * How sellers pay Karobar (shown on invoices and in the seller's "Plan & billing").
 * Set through env: BILLING_BANK_NAME, BILLING_ACCOUNT_TITLE, BILLING_ACCOUNT_NUMBER (or IBAN),
 * BILLING_JAZZCASH_NUMBER, BILLING_EASYPAISA_NUMBER, BILLING_PAYMENT_NOTE, BILLING_DUE_DAYS (default 7).
 */
export interface PaymentInstructions {
  bank: { bankName: string; accountTitle: string; accountNumber: string } | null;
  jazzcash: string | null;
  easypaisa: string | null;
  note: string;
  configured: boolean;
}

const env = (name: string) => process.env[name]?.trim() || null;

export function paymentInstructions(): PaymentInstructions {
  const bankName = env("BILLING_BANK_NAME");
  const accountNumber = env("BILLING_ACCOUNT_NUMBER");
  const bank = bankName && accountNumber ? { bankName, accountTitle: env("BILLING_ACCOUNT_TITLE") ?? "Karobar.shop", accountNumber } : null;
  const jazzcash = env("BILLING_JAZZCASH_NUMBER");
  // Hidden while EasyPaisa is switched off (see EASYPAISA_ENABLED).
  const easypaisa = isMethodOffered("easypaisa") ? env("BILLING_EASYPAISA_NUMBER") : null;
  return {
    bank,
    jazzcash,
    easypaisa,
    note: env("BILLING_PAYMENT_NOTE") ?? "Write your invoice number in the payment reference, then send us a screenshot on WhatsApp.",
    configured: Boolean(bank || jazzcash || easypaisa),
  };
}

export function invoiceDueDays(): number {
  const n = Number.parseInt(process.env.BILLING_DUE_DAYS ?? "", 10);
  return Number.isFinite(n) && n >= 0 && n <= 90 ? n : 7;
}
