/**
 * JazzCash hosted checkout ("Page Redirection", API v1.1).
 *
 * The documented part — implemented and tested — is the secure hash: HMAC-SHA256, keyed with
 * the merchant's Integrity Salt, over the Integrity Salt followed by the values of every
 * non-empty `pp…` field (except `pp_SecureHash`) in ascending field-name order, joined with `&`;
 * the hex digest is upper-cased. Callbacks (POSTed to `pp_ReturnURL`) are verified the same way,
 * and `pp_ResponseCode` "000" means success.
 *
 * The request field values are in `buildJazzcashFields` (unverified defaults: TxnType, BankID,
 * ProductID, description rules). Check them against the merchant's integration guide before
 * going live with `JAZZCASH_ENV=production`.
 */
import { createHmac } from "node:crypto";

import { safeEqual } from "@/lib/crypto";

import { jazzcashConfig, type JazzcashConfig } from "./config";
import { invalidCallback, notConfigured, type CallbackPayload, type CallbackResult, type CheckoutOrder, type CheckoutResult, type PaymentGateway } from "./types";

/** pp_SecureHash for a set of JazzCash fields. */
export function jazzcashSecureHash(fields: Record<string, string | null | undefined>, integritySalt: string): string {
  const keys = Object.keys(fields)
    .filter((k) => k.startsWith("pp") && k !== "pp_SecureHash")
    .filter((k) => fields[k] !== undefined && fields[k] !== null && String(fields[k]) !== "")
    .sort();
  const message = [integritySalt, ...keys.map((k) => String(fields[k]))].join("&");
  return createHmac("sha256", integritySalt).update(message, "utf8").digest("hex").toUpperCase();
}

/** `yyyyMMddHHmmss` in Pakistan time (UTC+5, no DST) — the format JazzCash expects. */
export function jazzcashTimestamp(date: Date): string {
  const pk = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pk.getUTCFullYear()}${pad(pk.getUTCMonth() + 1)}${pad(pk.getUTCDate())}${pad(pk.getUTCHours())}${pad(pk.getUTCMinutes())}${pad(pk.getUTCSeconds())}`;
}

/**
 * Request fields (without the hash). UNVERIFIED DETAILS live here only: the TxnType / BankID /
 * ProductID defaults and the 1-day expiry come from public sample integrations, not from a
 * merchant agreement.
 */
export function buildJazzcashFields(order: CheckoutOrder, amount: number, config: Pick<JazzcashConfig, "merchantId" | "password">, now = new Date()): Record<string, string> {
  const clean = (s: string, max: number) => s.replace(/[^A-Za-z0-9 \-]/g, "").slice(0, max).trim();
  return {
    pp_Version: "1.1",
    pp_TxnType: "MWALLET",
    pp_Language: "EN",
    pp_MerchantID: config.merchantId,
    pp_SubMerchantID: "",
    pp_Password: config.password,
    pp_BankID: "TBANK",
    pp_ProductID: "RETL",
    pp_TxnRefNo: order.ref,
    // Amount in paisa (PKR × 100), no decimals.
    pp_Amount: String(amount * 100),
    pp_TxnCurrency: "PKR",
    pp_TxnDateTime: jazzcashTimestamp(now),
    pp_BillReference: clean(order.orderNumber, 20) || "order",
    pp_Description: clean(`${order.businessName} order ${order.orderNumber}`, 100) || "Order payment",
    pp_TxnExpiryDateTime: jazzcashTimestamp(new Date(now.getTime() + 24 * 60 * 60 * 1000)),
    pp_ReturnURL: `${order.baseUrl}/api/webhooks/payments/jazzcash`,
    ppmpf_1: order.orderNumber,
  };
}

export function createJazzcashGateway(config: JazzcashConfig | null = jazzcashConfig(), now: () => Date = () => new Date()): PaymentGateway {
  return {
    name: "jazzcash",

    async createCheckout(order: CheckoutOrder, amount: number): Promise<CheckoutResult> {
      if (!config) throw notConfigured("JazzCash online payment");
      const fields = buildJazzcashFields(order, amount, config, now());
      fields.pp_SecureHash = jazzcashSecureHash(fields, config.integritySalt);
      return { formPost: { action: config.checkoutUrl, fields }, gatewayId: order.ref };
    },

    async verifyCallback(payload: CallbackPayload): Promise<CallbackResult> {
      if (!config) throw notConfigured("JazzCash online payment");
      const fields = Object.fromEntries(new URLSearchParams(payload.body));
      const given = (fields.pp_SecureHash ?? "").toUpperCase();
      const expected = jazzcashSecureHash(fields, config.integritySalt);
      if (!given || !safeEqual(given, expected)) throw invalidCallback();
      const ref = fields.pp_TxnRefNo ?? "";
      if (!ref) throw invalidCallback("Missing transaction reference");
      const paisa = Number(fields.pp_Amount);
      // Keep the payload for the seller's records, minus anything secret.
      const { pp_Password: _password, pp_SecureHash: _hash, ...raw } = fields; // eslint-disable-line @typescript-eslint/no-unused-vars
      return {
        ref,
        outcome: fields.pp_ResponseCode === "000" ? "paid" : "failed",
        amount: Number.isFinite(paisa) && paisa > 0 ? Math.round(paisa / 100) : null,
        gatewayTxnId: fields.pp_RetreivalReferenceNo || fields.pp_TxnRefNo || null,
        raw: { provider: "jazzcash", ...raw },
      };
    },
  };
}
