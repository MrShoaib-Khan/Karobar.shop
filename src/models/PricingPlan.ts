import { Schema, type HydratedDocument, type Types } from "mongoose";

import { PLAN_TYPES, type PlanType } from "@/constants/ledger";

import { defineModel, type Timestamps } from "./shared";

/** The custom-plan fields; shared with Invite.plan. */
export interface IPlanTerms {
  planType: PlanType;
  /** % of delivered order value. */
  commissionPercent: number;
  /** Integer PKR per month. */
  monthlyFee: number;
  /** Integer PKR per order handled by the AI agent. */
  aiFeePerOrder: number;
  /** % added to courier cost (seller only sees the final rate). */
  shippingMarkupPercent: number;
  /** Orders per month free of commission / AI fee. */
  freeOrdersPerMonth: number;
  notes?: string;
}

/** Per-seller pricing, set by the admin (no public prices — PLAN D7). */
export interface IPricingPlan extends IPlanTerms, Timestamps {
  _id: Types.ObjectId;
  /** One active plan per seller. */
  sellerId: Types.ObjectId;
  isActive: boolean;
  agreedAt?: Date | null;
  validFrom: Date;
  validUntil?: Date | null;
  createdBy?: Types.ObjectId | null;
  updatedBy?: Types.ObjectId | null;
}

export type PricingPlanDoc = HydratedDocument<IPricingPlan>;

/** Zero-fee terms for `planType: "free"`. */
export const FREE_PLAN_TERMS: IPlanTerms = {
  planType: "free",
  commissionPercent: 0,
  monthlyFee: 0,
  aiFeePerOrder: 0,
  shippingMarkupPercent: 0,
  freeOrdersPerMonth: 0,
};

export const planTermsDefinition = {
  planType: { type: String, enum: PLAN_TYPES, default: "custom" },
  commissionPercent: { type: Number, min: 0, max: 100, default: 0 },
  monthlyFee: { type: Number, min: 0, default: 0 },
  aiFeePerOrder: { type: Number, min: 0, default: 0 },
  shippingMarkupPercent: { type: Number, min: 0, max: 500, default: 0 },
  freeOrdersPerMonth: { type: Number, min: 0, default: 0 },
  notes: { type: String, trim: true, maxlength: 2000 },
} as const;

const pricingPlanSchema = new Schema<IPricingPlan>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ...planTermsDefinition,
    isActive: { type: Boolean, default: true },
    agreedAt: { type: Date, default: null },
    validFrom: { type: Date, default: Date.now },
    validUntil: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false }
);

pricingPlanSchema.index({ sellerId: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
pricingPlanSchema.index({ sellerId: 1, validFrom: -1 });

const PricingPlan = defineModel<IPricingPlan>("PricingPlan", pricingPlanSchema);
export { PricingPlan };
export default PricingPlan;
