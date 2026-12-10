import { Schema, type HydratedDocument, type Types } from "mongoose";

import { LEDGER_DIRECTIONS, LEDGER_ENTRY_TYPES, LEDGER_STATUSES, type LedgerDirection, type LedgerEntryType, type LedgerStatus } from "@/constants/ledger";
import { COURIERS, type Courier } from "@/constants/couriers";

import { actorSchema, defineModel, integerAmount, type IActor, type Timestamps } from "./shared";

/**
 * Seller money movements. `credit` = money owed to / received by the seller,
 * `debit` = money the seller pays or loses (refunds, return charges, fees).
 */
export interface ILedgerEntry extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  type: LedgerEntryType;
  direction: LedgerDirection;
  /** Positive integer PKR. */
  amount: number;
  status: LedgerStatus;
  orderId?: Types.ObjectId | null;
  shipmentId?: Types.ObjectId | null;
  paymentId?: Types.ObjectId | null;
  refundId?: Types.ObjectId | null;
  invoiceId?: Types.ObjectId | null;
  courier?: Courier | null;
  reference?: string | null;
  description?: string;
  occurredAt: Date;
  /** When expected money is due (COD remittance) — overdue alerts use this. */
  dueAt?: Date | null;
  settledAt?: Date | null;
  /** cod_expected: how much of `amount` couriers have paid so far (partial remittances). */
  settledAmount?: number;
  /** cod_expected / cod_received: the courier remittance that settled it. */
  remittanceId?: Types.ObjectId | null;
  createdBy: IActor;
  metadata?: Record<string, unknown> | null;
}

export type LedgerEntryDoc = HydratedDocument<ILedgerEntry>;

const ledgerEntrySchema = new Schema<ILedgerEntry>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: LEDGER_ENTRY_TYPES, required: true },
    direction: { type: String, enum: LEDGER_DIRECTIONS, required: true },
    amount: { type: Number, required: true, min: 0, validate: integerAmount },
    status: { type: String, enum: LEDGER_STATUSES, default: "settled" },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", default: null },
    shipmentId: { type: Schema.Types.ObjectId, ref: "Shipment", default: null },
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment", default: null },
    refundId: { type: Schema.Types.ObjectId, ref: "Refund", default: null },
    invoiceId: { type: Schema.Types.ObjectId, ref: "Invoice", default: null },
    courier: { type: String, enum: COURIERS, default: null },
    reference: { type: String, default: null },
    description: { type: String, trim: true, maxlength: 500 },
    occurredAt: { type: Date, default: Date.now },
    dueAt: { type: Date, default: null },
    settledAt: { type: Date, default: null },
    settledAmount: { type: Number, default: 0, min: 0 },
    remittanceId: { type: Schema.Types.ObjectId, ref: "CodRemittance", default: null },
    createdBy: { type: actorSchema, required: true },
    metadata: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, versionKey: false }
);

ledgerEntrySchema.index({ sellerId: 1, occurredAt: -1 });
ledgerEntrySchema.index({ sellerId: 1, type: 1, occurredAt: -1 });
ledgerEntrySchema.index({ sellerId: 1, status: 1, dueAt: 1 });
ledgerEntrySchema.index({ sellerId: 1, orderId: 1 });
ledgerEntrySchema.index({ sellerId: 1, type: 1, status: 1, courier: 1, dueAt: 1 }); // COD collections

const LedgerEntry = defineModel<ILedgerEntry>("LedgerEntry", ledgerEntrySchema);
export { LedgerEntry };
export default LedgerEntry;
