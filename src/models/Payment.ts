import { Schema, type HydratedDocument, type Types } from "mongoose";

import { PAYMENT_METHODS, PAYMENT_RECORD_STATUSES, type PaymentMethod, type PaymentRecordStatus } from "@/constants/payments";

import { actorSchema, auditEntrySchema, defineModel, integerAmount, type IActor, type IAuditEntry, type Timestamps } from "./shared";

export interface IPayment extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  orderId: Types.ObjectId;
  customerId?: Types.ObjectId | null;
  method: PaymentMethod;
  /** "mock", "jazzcash", "stripe", "manual"… */
  provider: string;
  /** Amount received / claimed (integer PKR). */
  amount: number;
  /** Amount that was due when this payment started. */
  expectedAmount: number;
  /** What the customer said they sent (proofs). `amount` becomes the approved amount on verification. */
  claimedAmount?: number | null;
  status: PaymentRecordStatus;
  /** Gateway transaction id (unique per provider). */
  providerRef?: string | null;
  /** Bank-transfer / wallet proof uploaded by the customer. */
  proof?: { fileId?: Types.ObjectId | null; reference?: string | null; senderName?: string | null; uploadedAt?: Date | null } | null;
  verifiedAt?: Date | null;
  verifiedBy?: IActor | null;
  rejectionReason?: string | null;
  /** Raw gateway payload (no secrets). */
  raw?: unknown;
  auditLog: IAuditEntry[];
}

export type PaymentDoc = HydratedDocument<IPayment>;

const paymentSchema = new Schema<IPayment>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", default: null },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    provider: { type: String, default: "manual" },
    amount: { type: Number, required: true, min: 0, validate: integerAmount },
    expectedAmount: { type: Number, required: true, min: 0, validate: integerAmount },
    claimedAmount: { type: Number, default: null, min: 0 },
    status: { type: String, enum: PAYMENT_RECORD_STATUSES, default: "pending" },
    providerRef: { type: String, default: null },
    proof: {
      type: new Schema(
        {
          fileId: { type: Schema.Types.ObjectId, default: null },
          reference: { type: String, trim: true, default: null },
          senderName: { type: String, trim: true, default: null },
          uploadedAt: { type: Date, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
    verifiedAt: { type: Date, default: null },
    verifiedBy: { type: actorSchema, default: null },
    rejectionReason: { type: String, default: null },
    raw: { type: Schema.Types.Mixed },
    auditLog: { type: [auditEntrySchema], default: [] },
  },
  { timestamps: true, versionKey: false }
);

paymentSchema.index({ sellerId: 1, orderId: 1, createdAt: -1 });
paymentSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
paymentSchema.index({ provider: 1, providerRef: 1 }, { unique: true, partialFilterExpression: { providerRef: { $type: "string" } } });

const Payment = defineModel<IPayment>("Payment", paymentSchema);
export { Payment };
export default Payment;
