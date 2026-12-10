/** Return policy settings: one `ReturnPolicy` per seller, with defaults when none is saved. */
import type { ClientSession } from "mongoose";

import { DEFAULT_RETURN_WINDOW_DAYS, type ReturnReason, type ReturnShippingPayer } from "@/constants/returns";
import type { PrepaidRuleLevel } from "@/constants/risk";
import { connectDB } from "@/lib/db";
import { ReturnPolicy, type IReturnPolicy, type ReturnRefundMethod } from "@/models/ReturnPolicy";
import type { ReturnPolicyDTO } from "@/types/returns";
import { DEFAULT_ALLOWED_REASONS, returnPolicySchema, type ReturnPolicyInput } from "@/validators/returns";

import { oid, type Oid } from "./common";

export interface EffectivePolicy {
  enabled: boolean;
  windowDays: number;
  allowedReasons: ReturnReason[];
  requirePhotoProof: boolean;
  returnShippingPaidBy: ReturnShippingPayer;
  refundMethod: ReturnRefundMethod;
  allowExchange: boolean;
  policyText: string;
  prepaidRiskLevel: PrepaidRuleLevel;
  updatedAt: Date | null;
}

/** Defaults (blueprint "Return Policy Engine"): 7 days from delivery, photo proof, seller pays return shipping for their mistakes. */
export const POLICY_DEFAULTS: EffectivePolicy = {
  enabled: true,
  windowDays: DEFAULT_RETURN_WINDOW_DAYS,
  allowedReasons: [...DEFAULT_ALLOWED_REASONS],
  requirePhotoProof: true,
  returnShippingPaidBy: "depends_on_reason",
  refundMethod: "original_payment",
  allowExchange: true,
  policyText: "",
  prepaidRiskLevel: "off",
  updatedAt: null,
};

function fromDoc(doc: Partial<IReturnPolicy> | null): EffectivePolicy {
  if (!doc) return { ...POLICY_DEFAULTS, allowedReasons: [...POLICY_DEFAULTS.allowedReasons] };
  return {
    enabled: doc.enabled ?? POLICY_DEFAULTS.enabled,
    windowDays: doc.windowDays ?? POLICY_DEFAULTS.windowDays,
    allowedReasons: doc.allowedReasons?.length ? [...doc.allowedReasons] : [...POLICY_DEFAULTS.allowedReasons],
    requirePhotoProof: doc.requirePhotoProof ?? POLICY_DEFAULTS.requirePhotoProof,
    returnShippingPaidBy: doc.returnShippingPaidBy ?? POLICY_DEFAULTS.returnShippingPaidBy,
    refundMethod: doc.refundMethod ?? POLICY_DEFAULTS.refundMethod,
    allowExchange: doc.allowExchange ?? POLICY_DEFAULTS.allowExchange,
    policyText: doc.policyText ?? "",
    prepaidRiskLevel: doc.prepaidRiskLevel ?? "off",
    updatedAt: doc.updatedAt ?? null,
  };
}

export function toPolicyDTO(p: EffectivePolicy): ReturnPolicyDTO {
  return {
    enabled: p.enabled,
    windowDays: p.windowDays,
    allowedReasons: p.allowedReasons,
    requirePhotoProof: p.requirePhotoProof,
    returnShippingPaidBy: p.returnShippingPaidBy,
    refundMethod: p.refundMethod,
    allowExchange: p.allowExchange,
    policyText: p.policyText,
    prepaidRiskLevel: p.prepaidRiskLevel,
    updatedAt: p.updatedAt ? p.updatedAt.toISOString() : null,
  };
}

/** The seller's policy with defaults filled in (nothing is written). */
export async function loadPolicy(sellerId: Oid, options: { session?: ClientSession | null } = {}): Promise<EffectivePolicy> {
  await connectDB();
  const doc = await ReturnPolicy.findOne({ sellerId: oid(sellerId) }, null, { session: options.session ?? undefined }).lean<IReturnPolicy>();
  return fromDoc(doc);
}

export async function getReturnPolicy(sellerId: Oid): Promise<ReturnPolicyDTO> {
  return toPolicyDTO(await loadPolicy(sellerId));
}

/** Saves the given fields (upsert). Unknown reasons / out-of-range windows → 400. */
export async function updateReturnPolicy(sellerId: Oid, input: ReturnPolicyInput): Promise<ReturnPolicyDTO> {
  const data = returnPolicySchema.parse(input);
  await connectDB();
  const current = await loadPolicy(sellerId);
  const next = { ...current, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) } as EffectivePolicy;
  next.allowedReasons = [...new Set(next.allowedReasons)];
  const { updatedAt: _ignored, ...fields } = next; // eslint-disable-line @typescript-eslint/no-unused-vars
  const doc = await ReturnPolicy.findOneAndUpdate(
    { sellerId: oid(sellerId) },
    { $set: fields, $setOnInsert: { sellerId: oid(sellerId) } },
    { upsert: true, returnDocument: "after", runValidators: true }
  ).lean<IReturnPolicy>();
  return toPolicyDTO(fromDoc(doc));
}

/** Who pays return shipping for this reason ("depends on reason": the seller pays for their own mistakes). */
export function returnShippingPayerFor(policy: Pick<EffectivePolicy, "returnShippingPaidBy">, reason: ReturnReason): "seller" | "customer" {
  if (policy.returnShippingPaidBy === "seller" || policy.returnShippingPaidBy === "customer") return policy.returnShippingPaidBy;
  return SELLER_FAULT_REASONS.includes(reason) ? "seller" : "customer";
}

/** Reasons that are the seller's (or courier's) fault: wrong / damaged / missing items reship at the seller's cost. */
export const SELLER_FAULT_REASONS: readonly ReturnReason[] = ["wrong_item", "damaged", "missing_item", "not_as_described", "quality_issue"];
