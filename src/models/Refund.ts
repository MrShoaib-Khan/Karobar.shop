import { Schema, type HydratedDocument, type Types } from "mongoose";

import { REFUND_METHODS, REFUND_STATUSES, type RefundMethod, type RefundStatus } from "@/constants/payments";

import { actorSchema, auditEntrySchema, defineModel, integerAmount, type IActor, type IAuditEntry, type Timestamps } from "./shared";

export interface IRefund extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  orderId: Types.ObjectId;
  customerId?: Types.ObjectId | null;
  returnRequestId?: Types.ObjectId | null;
  /** Integer PKR. */
  amount: number;
  method: RefundMethod;
  status: RefundStatus;
  /** Wallet / bank transaction reference entered by the seller. */
  reference?: string | null;
  /** Where the money goes. `accountNumber` should be stored encrypted (lib/crypto). */
  destination?: { accountTitle?: string | null; accountNumber?: string | null; bankName?: string | null } | null;
  reason?: string | null;
  completedAt?: Date | null;
  markedBy?: IActor | null;
  ledgerEntryId?: Types.ObjectId | null;
  auditLog: IAuditEntry[];
  // --- Phase 3C additions ---
  /** Why the refund exists. */
  source: RefundSource;
  /** Item-level refund (partial delivery, one damaged item). */
  items: { orderItemId: Types.ObjectId; name: string; quantity: number }[];
  /** Paid back through the order's original (prepaid) method. Manual in V1: the seller enters the reference. */
  toOriginalMethod: boolean;
  failureReason?: string | null;
  createdBy?: IActor | null;
}

export const REFUND_SOURCES = ["return", "cancellation", "partial_cancellation", "exchange_difference", "manual"] as const;
export type RefundSource = (typeof REFUND_SOURCES)[number];

export type RefundDoc = HydratedDocument<IRefund>;

const refundSchema = new Schema<IRefund>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", default: null },
    returnRequestId: { type: Schema.Types.ObjectId, ref: "ReturnRequest", default: null },
    amount: { type: Number, required: true, min: 1, validate: integerAmount },
    method: { type: String, enum: REFUND_METHODS, required: true },
    status: { type: String, enum: REFUND_STATUSES, default: "pending" },
    reference: { type: String, trim: true, default: null },
    destination: {
      type: new Schema({ accountTitle: String, accountNumber: String, bankName: String }, { _id: false }),
      default: null,
    },
    reason: { type: String, default: null },
    completedAt: { type: Date, default: null },
    markedBy: { type: actorSchema, default: null },
    ledgerEntryId: { type: Schema.Types.ObjectId, ref: "LedgerEntry", default: null },
    auditLog: { type: [auditEntrySchema], default: [] },
    source: { type: String, enum: REFUND_SOURCES, default: "manual" },
    items: {
      type: [new Schema({ orderItemId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true }, quantity: { type: Number, required: true, min: 1 } }, { _id: false })],
      default: [],
    },
    toOriginalMethod: { type: Boolean, default: false },
    failureReason: { type: String, default: null },
    createdBy: { type: actorSchema, default: null },
  },
  { timestamps: true, versionKey: false }
);

refundSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
refundSchema.index({ sellerId: 1, orderId: 1 });

const Refund = defineModel<IRefund>("Refund", refundSchema);
export { Refund };
export default Refund;
