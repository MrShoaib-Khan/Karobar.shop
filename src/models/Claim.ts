import { Schema, type HydratedDocument, type Types } from "mongoose";

import { CLAIM_STATUSES, CLAIM_TYPES, type ClaimStatus, type ClaimType } from "@/constants/claims";
import { COURIERS, type Courier } from "@/constants/couriers";

import { actorSchema, auditEntrySchema, defineModel, integerAmount, type IActor, type IAuditEntry, type Timestamps } from "./shared";

/**
 * A courier problem claim (PLAN §4): lost in transit, damaged by the courier, or "delivered but
 * not received". open → filed → reimbursed | rejected. Reimbursement writes a `claim` ledger entry.
 */
export interface IClaim extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  orderId: Types.ObjectId;
  customerId?: Types.ObjectId | null;
  shipmentId?: Types.ObjectId | null;
  /** The customer's dispute / return request this claim came from. */
  returnRequestId?: Types.ObjectId | null;
  type: ClaimType;
  status: ClaimStatus;
  courier?: Courier | null;
  trackingNumber?: string | null;
  /** Integer PKR — the courier reimburses up to the declared value. */
  declaredValue: number;
  description?: string | null;
  /** GridFS ids (private) of photos / pickup scans. */
  evidence: Types.ObjectId[];
  /** Courier's claim/complaint number once filed. */
  courierReference?: string | null;
  filedAt?: Date | null;
  /** Latest expected decision date (courier timeline in working days). */
  expectedBy?: Date | null;
  resolvedAt?: Date | null;
  reimbursedAmount?: number | null;
  rejectionReason?: string | null;
  ledgerEntryId?: Types.ObjectId | null;
  statusHistory: { status: ClaimStatus; at: Date; by: IActor; note?: string }[];
  auditLog: IAuditEntry[];
  createdBy: IActor;
}

export type ClaimDoc = HydratedDocument<IClaim>;

const claimSchema = new Schema<IClaim>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", default: null },
    shipmentId: { type: Schema.Types.ObjectId, ref: "Shipment", default: null },
    returnRequestId: { type: Schema.Types.ObjectId, ref: "ReturnRequest", default: null },
    type: { type: String, enum: CLAIM_TYPES, required: true },
    status: { type: String, enum: CLAIM_STATUSES, default: "open" },
    courier: { type: String, enum: COURIERS, default: null },
    trackingNumber: { type: String, default: null },
    declaredValue: { type: Number, required: true, min: 0, validate: integerAmount },
    description: { type: String, trim: true, maxlength: 2000, default: null },
    evidence: { type: [{ type: Schema.Types.ObjectId }], default: [] },
    courierReference: { type: String, trim: true, maxlength: 100, default: null },
    filedAt: { type: Date, default: null },
    expectedBy: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    reimbursedAmount: { type: Number, default: null, min: 0 },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
    ledgerEntryId: { type: Schema.Types.ObjectId, ref: "LedgerEntry", default: null },
    statusHistory: {
      type: [new Schema({ status: { type: String, enum: CLAIM_STATUSES, required: true }, at: { type: Date, default: Date.now }, by: { type: actorSchema, required: true }, note: String }, { _id: false })],
      default: [],
    },
    auditLog: { type: [auditEntrySchema], default: [] },
    createdBy: { type: actorSchema, required: true },
  },
  { timestamps: true, versionKey: false }
);

claimSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
claimSchema.index({ sellerId: 1, orderId: 1 });

const Claim = defineModel<IClaim>("Claim", claimSchema);
export { Claim };
export default Claim;
