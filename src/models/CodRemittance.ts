import { Schema, type HydratedDocument, type Types } from "mongoose";

import { COURIERS, type Courier } from "@/constants/couriers";

import { actorSchema, defineModel, integerAmount, type IActor, type Timestamps } from "./shared";

export const REMITTANCE_LINE_RESULTS = ["matched", "short", "over", "extra", "missing"] as const;
export type RemittanceLineResult = (typeof REMITTANCE_LINE_RESULTS)[number];

/**
 * One line of a courier COD remittance:
 * - matched: paid exactly what was expected
 * - short:   paid less (the rest stays outstanding)
 * - over:    paid more than expected
 * - extra:   a parcel in the statement we weren't expecting money for
 * - missing: a parcel due by the remittance date that the courier didn't pay
 */
export interface IRemittanceLine {
  _id: Types.ObjectId;
  result: RemittanceLineResult;
  trackingNumber?: string | null;
  orderId?: Types.ObjectId | null;
  orderNumber?: string | null;
  shipmentId?: Types.ObjectId | null;
  ledgerEntryId?: Types.ObjectId | null;
  /** What was still outstanding before this remittance (0 for extra lines). */
  expected: number;
  /** What the courier paid on this line (0 for missing lines). */
  received: number;
  /** Mismatch follow-up done (or not needed for matched lines). */
  resolved: boolean;
  resolvedAt?: Date | null;
  resolution?: string | null;
}

/** A COD payment from a courier to the seller, matched against `cod_expected` ledger entries. */
export interface ICodRemittance extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  courier: Courier;
  /** When the money reached the seller. */
  remittedAt: Date;
  /** Sum of the lines the courier paid (integer PKR). */
  amount: number;
  reference?: string | null;
  source: "manual" | "csv";
  lines: IRemittanceLine[];
  /** Count of lines still needing follow-up. */
  openIssues: number;
  createdBy: IActor;
}

export type CodRemittanceDoc = HydratedDocument<ICodRemittance>;

const lineSchema = new Schema<IRemittanceLine>({
  result: { type: String, enum: REMITTANCE_LINE_RESULTS, required: true },
  trackingNumber: { type: String, trim: true, default: null },
  orderId: { type: Schema.Types.ObjectId, ref: "Order", default: null },
  orderNumber: { type: String, default: null },
  shipmentId: { type: Schema.Types.ObjectId, ref: "Shipment", default: null },
  ledgerEntryId: { type: Schema.Types.ObjectId, ref: "LedgerEntry", default: null },
  expected: { type: Number, default: 0, min: 0, validate: integerAmount },
  received: { type: Number, default: 0, min: 0, validate: integerAmount },
  resolved: { type: Boolean, default: false },
  resolvedAt: { type: Date, default: null },
  resolution: { type: String, trim: true, maxlength: 300, default: null },
});

const codRemittanceSchema = new Schema<ICodRemittance>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    courier: { type: String, enum: COURIERS, required: true },
    remittedAt: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0, validate: integerAmount },
    reference: { type: String, trim: true, maxlength: 120, default: null },
    source: { type: String, enum: ["manual", "csv"], default: "manual" },
    lines: { type: [lineSchema], default: [] },
    openIssues: { type: Number, default: 0, min: 0 },
    createdBy: { type: actorSchema, required: true },
  },
  { timestamps: true, versionKey: false, collection: "cod_remittances" }
);

codRemittanceSchema.index({ sellerId: 1, remittedAt: -1 });
codRemittanceSchema.index({ sellerId: 1, openIssues: 1 });

const CodRemittance = defineModel<ICodRemittance>("CodRemittance", codRemittanceSchema);
export { CodRemittance };
export default CodRemittance;
