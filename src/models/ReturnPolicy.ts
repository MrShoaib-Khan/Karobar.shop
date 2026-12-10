import { Schema, type HydratedDocument, type Types } from "mongoose";

import { DEFAULT_RETURN_WINDOW_DAYS, RETURN_REASONS, RETURN_SHIPPING_PAYERS, type ReturnReason, type ReturnShippingPayer } from "@/constants/returns";
import { REFUND_METHODS, type RefundMethod } from "@/constants/payments";
import { PREPAID_RULE_LEVELS, type PrepaidRuleLevel } from "@/constants/risk";

import { defineModel, type Timestamps } from "./shared";

export interface IReturnPolicy extends Timestamps {
  _id: Types.ObjectId;
  /** One policy per seller. */
  sellerId: Types.ObjectId;
  enabled: boolean;
  windowDays: number;
  allowedReasons: ReturnReason[];
  requirePhotoProof: boolean;
  returnShippingPaidBy: ReturnShippingPayer;
  refundMethods: RefundMethod[];
  allowExchange: boolean;
  allowPartialRefund: boolean;
  nonReturnableCategoryIds: Types.ObjectId[];
  /** Free text shown to customers on the tracking page. */
  policyText?: string;
  /**
   * How approved refunds are paid: `original_payment` (prepaid → same method, COD → the
   * customer's JazzCash/EasyPaisa/bank details), `store_credit`, or `manual` (seller decides).
   */
  refundMethod: ReturnRefundMethod;
  /** Risk rule: no cash on delivery for customers at/above this risk level ("off" = no rule). */
  prepaidRiskLevel: PrepaidRuleLevel;
}

export const RETURN_REFUND_METHODS = ["original_payment", "store_credit", "manual"] as const;
export type ReturnRefundMethod = (typeof RETURN_REFUND_METHODS)[number];

export type ReturnPolicyDoc = HydratedDocument<IReturnPolicy>;

const returnPolicySchema = new Schema<IReturnPolicy>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    enabled: { type: Boolean, default: true },
    windowDays: { type: Number, min: 0, max: 90, default: DEFAULT_RETURN_WINDOW_DAYS },
    allowedReasons: { type: [{ type: String, enum: RETURN_REASONS }], default: () => [...RETURN_REASONS] },
    requirePhotoProof: { type: Boolean, default: true },
    returnShippingPaidBy: { type: String, enum: RETURN_SHIPPING_PAYERS, default: "depends_on_reason" },
    refundMethods: { type: [{ type: String, enum: REFUND_METHODS }], default: () => ["jazzcash", "easypaisa", "bank_transfer"] },
    allowExchange: { type: Boolean, default: true },
    allowPartialRefund: { type: Boolean, default: true },
    nonReturnableCategoryIds: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
    policyText: { type: String, trim: true, maxlength: 5000 },
    refundMethod: { type: String, enum: RETURN_REFUND_METHODS, default: "original_payment" },
    prepaidRiskLevel: { type: String, enum: PREPAID_RULE_LEVELS, default: "off" },
  },
  { timestamps: true, versionKey: false }
);

returnPolicySchema.index({ sellerId: 1 }, { unique: true });

const ReturnPolicy = defineModel<IReturnPolicy>("ReturnPolicy", returnPolicySchema);
export { ReturnPolicy };
export default ReturnPolicy;
