import type { Types } from "mongoose";

import { isMethodOffered, offeredMethods, PAYMENT_METHOD_LABELS } from "@/constants/payments";
import { connectDB } from "@/lib/db";
import { gatewayFor, stripeEnabled } from "@/lib/payments";
import { jazzcashConfig } from "@/lib/payments/config";
import { PaymentSettings, type IPaymentSettings } from "@/models/PaymentSettings";
import type { PayMethodDTO, PaymentSettingsDTO } from "@/types/payments";
import { paymentSettingsSchema, type PaymentSettingsInput } from "@/validators/payments";

import { oid } from "../ledger/entries";

type Oid = Types.ObjectId | string;

type SettingsShape = Omit<IPaymentSettings, "_id" | "sellerId" | "createdAt" | "updatedAt">;

/** A new seller offers COD only. */
export const DEFAULT_PAYMENT_SETTINGS: SettingsShape = {
  cod: { enabled: true },
  jazzcash: { enabled: false, accountTitle: null, accountNumber: null, useGateway: false },
  easypaisa: { enabled: false, accountTitle: null, accountNumber: null, useGateway: false },
  bankTransfer: { enabled: false, bankName: null, accountTitle: null, iban: null, accountNumber: null },
  card: { enabled: false },
  instructions: null,
};

function gatewayState(method: "jazzcash" | "easypaisa"): "live" | "test" | "off" {
  const g = gatewayFor(method);
  if (!g) return "off";
  if (g === "mock") return "test";
  return method === "jazzcash" && jazzcashConfig() ? "live" : "off";
}

function toSettingsDTO(s: SettingsShape): PaymentSettingsDTO {
  const wallet = (w: SettingsShape["jazzcash"]) => ({
    enabled: Boolean(w?.enabled),
    accountTitle: w?.accountTitle ?? null,
    accountNumber: w?.accountNumber ?? null,
    useGateway: Boolean(w?.useGateway),
  });
  return {
    cod: { enabled: s.cod?.enabled ?? true },
    jazzcash: wallet(s.jazzcash),
    easypaisa: isMethodOffered("easypaisa") ? wallet(s.easypaisa) : { ...wallet(s.easypaisa), enabled: false, useGateway: false },
    bankTransfer: {
      enabled: Boolean(s.bankTransfer?.enabled),
      bankName: s.bankTransfer?.bankName ?? null,
      accountTitle: s.bankTransfer?.accountTitle ?? null,
      iban: s.bankTransfer?.iban ?? null,
      accountNumber: s.bankTransfer?.accountNumber ?? null,
    },
    card: { enabled: Boolean(s.card?.enabled) && stripeEnabled() },
    instructions: s.instructions ?? null,
    gateways: { jazzcash: gatewayState("jazzcash"), easypaisa: isMethodOffered("easypaisa") ? gatewayState("easypaisa") : "off", card: stripeEnabled() },
  };
}

/** Raw settings (defaults when the seller never saved any). */
export async function loadPaymentSettings(sellerId: Oid): Promise<SettingsShape> {
  await connectDB();
  const doc = await PaymentSettings.findOne({ sellerId: oid(sellerId) }).lean<IPaymentSettings>();
  return doc ?? DEFAULT_PAYMENT_SETTINGS;
}

export async function getPaymentSettings(sellerId: Oid): Promise<PaymentSettingsDTO> {
  return toSettingsDTO(await loadPaymentSettings(sellerId));
}

export async function updatePaymentSettings(sellerId: Oid, input: PaymentSettingsInput): Promise<PaymentSettingsDTO> {
  await connectDB();
  const values = paymentSettingsSchema.parse(input);
  // Cards can only be switched on when the platform has Stripe keys.
  const card = { enabled: values.card.enabled && stripeEnabled() };
  // A hidden wallet (EasyPaisa for now) can't be switched on; its saved details are kept.
  const easypaisa = isMethodOffered("easypaisa") ? values.easypaisa : { ...values.easypaisa, enabled: false, useGateway: false };
  const doc = await PaymentSettings.findOneAndUpdate(
    { sellerId: oid(sellerId) },
    { $set: { ...values, card, easypaisa } },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  ).lean<IPaymentSettings>();
  return toSettingsDTO(doc!);
}

/**
 * Ways a customer can pay this seller right now (the pay page). A wallet can appear twice: as an
 * online checkout (when the seller turned it on and a gateway can serve it) and as a manual
 * transfer to the seller's number.
 */
export function customerMethods(s: SettingsShape): PayMethodDTO[] {
  const out: PayMethodDTO[] = [];
  for (const method of offeredMethods(["jazzcash", "easypaisa"] as const)) {
    const w = s[method];
    if (!w?.enabled) continue;
    const gateway = w.useGateway ? gatewayFor(method) : null;
    if (gateway) out.push({ method, kind: "online", label: `Pay with ${PAYMENT_METHOD_LABELS[method]}`, test: gateway === "mock" });
    if (w.accountNumber) out.push({ method, kind: "manual", label: `Send to ${PAYMENT_METHOD_LABELS[method]} number`, accountTitle: w.accountTitle ?? null, accountNumber: w.accountNumber });
  }
  const b = s.bankTransfer;
  if (b?.enabled && b.iban) {
    out.push({ method: "bank_transfer", kind: "manual", label: "Bank transfer", bankName: b.bankName ?? null, accountTitle: b.accountTitle ?? null, iban: b.iban, accountNumber: b.accountNumber ?? null });
  }
  if (s.card?.enabled && stripeEnabled()) out.push({ method: "stripe", kind: "online", label: "Debit / credit card" });
  return out;
}
