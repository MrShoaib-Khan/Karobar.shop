import { Schema, type HydratedDocument, type Types } from "mongoose";

import { CHARGE_STATUSES, type ChargeStatus } from "@/constants/ledger";

import { defineModel, integerAmount, type Timestamps } from "./shared";

/**
 * A manual charge the admin raises against a seller (setup fee, custom work, one-off billing).
 * Pending charges are rolled into the next Invoice as `charge` lines (Invoice.lines[].chargeId),
 * or settled directly by recording a payment here.
 */
export interface ICharge extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  /** Positive integer PKR. */
  amount: number;
  description: string;
  dueDate?: Date | null;
  status: ChargeStatus;
  paidAt?: Date | null;
  /** How it was paid: bank_transfer, jazzcash, cash… */
  method?: string | null;
  reference?: string | null;
  invoiceId?: Types.ObjectId | null;
  /** Admin user id. */
  createdBy: Types.ObjectId;
  notes?: string;
}

export type ChargeDoc = HydratedDocument<ICharge>;

const chargeSchema = new Schema<ICharge>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 1, validate: integerAmount },
    description: { type: String, required: true, trim: true, maxlength: 500 },
    dueDate: { type: Date, default: null },
    status: { type: String, enum: CHARGE_STATUSES, default: "pending" },
    paidAt: { type: Date, default: null },
    method: { type: String, default: null },
    reference: { type: String, default: null },
    invoiceId: { type: Schema.Types.ObjectId, ref: "Invoice", default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    notes: { type: String, trim: true, maxlength: 2000 },
  },
  { timestamps: true, versionKey: false }
);

chargeSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
chargeSchema.index({ status: 1, dueDate: 1 });

const Charge = defineModel<ICharge>("Charge", chargeSchema);
export { Charge };
export default Charge;
