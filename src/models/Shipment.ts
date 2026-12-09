import { Schema, type HydratedDocument, type Types } from "mongoose";

import {
  COD_REMITTANCE_STATUSES,
  COURIERS,
  SHIPMENT_MODES,
  SHIPMENT_STATUSES,
  type CodRemittanceStatus,
  type Courier,
  type ShipmentMode,
  type ShipmentStatus,
} from "@/constants/couriers";
import { ORDER_STATUSES, type OrderStatus } from "@/constants/orders";

import { addressSchema, auditEntrySchema, defineModel, dimensionsSchema, type IAddress, type IAuditEntry, type IDimensions, type Timestamps } from "./shared";

export interface ITrackingEvent {
  at: Date;
  /** Normalized status. */
  status: ShipmentStatus;
  /** Courier's own status text/code. */
  rawStatus: string;
  location?: string;
  description?: string;
}

export interface IShipment extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  orderId: Types.ObjectId;
  mode: ShipmentMode;
  /** null for self-delivery. */
  courier?: Courier | null;
  /** "mock" or the real provider key. */
  provider: string;
  trackingNumber?: string | null;
  /** Courier-side booking id when different from the tracking number. */
  providerRef?: string | null;
  status: ShipmentStatus;
  /** Last raw courier status + code, and the order status it mapped to. */
  courierStatus?: string | null;
  courierStatusCode?: string | null;
  mappedOrderStatus?: OrderStatus | null;
  trackingEvents: ITrackingEvent[];
  labelUrl?: string | null;
  labelFileId?: Types.ObjectId | null;
  pickup: { scheduledFor?: Date | null; confirmedAt?: Date | null; address?: IAddress | null; reference?: string | null };
  destination: IAddress;
  /** Integer PKR to collect on delivery (0 for prepaid). */
  codAmount: number;
  declaredWeightGrams: number;
  /** Weight the courier billed (weight discrepancy goes to the ledger). */
  billedWeightGrams?: number | null;
  dimensions: IDimensions;
  volumetricWeightGrams: number;
  /** What the seller pays (incl. platform markup), integer PKR. */
  shippingCharge: number;
  /** Courier's cost to the platform, integer PKR. */
  courierCost: number;
  fees: { cod: number; fuel: number; remote: number; markup: number };
  bookedAt?: Date | null;
  pickedUpAt?: Date | null;
  deliveredAt?: Date | null;
  returnedAt?: Date | null;
  cancelledAt?: Date | null;
  attempts: number;
  codRemittance: {
    status: CodRemittanceStatus;
    expectedAt?: Date | null;
    remittedAt?: Date | null;
    amount?: number | null;
    reference?: string | null;
  };
  lastSyncedAt?: Date | null;
  auditLog: IAuditEntry[];
}

export type ShipmentDoc = HydratedDocument<IShipment>;

const trackingEventSchema = new Schema<ITrackingEvent>(
  {
    at: { type: Date, required: true },
    status: { type: String, enum: SHIPMENT_STATUSES, required: true },
    rawStatus: { type: String, required: true },
    location: String,
    description: String,
  },
  { _id: false }
);

const shipmentSchema = new Schema<IShipment>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    mode: { type: String, enum: SHIPMENT_MODES, default: "courier" },
    courier: { type: String, enum: COURIERS, default: null },
    provider: { type: String, default: "mock" },
    trackingNumber: { type: String, trim: true, default: null },
    providerRef: { type: String, default: null },
    status: { type: String, enum: SHIPMENT_STATUSES, default: "booked" },
    courierStatus: { type: String, default: null },
    courierStatusCode: { type: String, default: null },
    mappedOrderStatus: { type: String, enum: ORDER_STATUSES, default: null },
    trackingEvents: { type: [trackingEventSchema], default: [] },
    labelUrl: { type: String, default: null },
    labelFileId: { type: Schema.Types.ObjectId, default: null },
    pickup: {
      scheduledFor: { type: Date, default: null },
      confirmedAt: { type: Date, default: null },
      address: { type: addressSchema, default: null },
      reference: { type: String, default: null },
    },
    destination: { type: addressSchema, required: true },
    codAmount: { type: Number, default: 0, min: 0 },
    declaredWeightGrams: { type: Number, required: true, min: 0 },
    billedWeightGrams: { type: Number, default: null },
    dimensions: { type: dimensionsSchema, default: () => ({}) },
    volumetricWeightGrams: { type: Number, default: 0 },
    shippingCharge: { type: Number, default: 0, min: 0 },
    courierCost: { type: Number, default: 0, min: 0 },
    fees: {
      cod: { type: Number, default: 0 },
      fuel: { type: Number, default: 0 },
      remote: { type: Number, default: 0 },
      markup: { type: Number, default: 0 },
    },
    bookedAt: { type: Date, default: null },
    pickedUpAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    returnedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    attempts: { type: Number, default: 0 },
    codRemittance: {
      status: { type: String, enum: COD_REMITTANCE_STATUSES, default: "not_applicable" },
      expectedAt: { type: Date, default: null },
      remittedAt: { type: Date, default: null },
      amount: { type: Number, default: null },
      reference: { type: String, default: null },
    },
    lastSyncedAt: { type: Date, default: null },
    auditLog: { type: [auditEntrySchema], default: [] },
  },
  { timestamps: true, versionKey: false }
);

shipmentSchema.index({ courier: 1, trackingNumber: 1 }, { unique: true, partialFilterExpression: { trackingNumber: { $type: "string" } } });
shipmentSchema.index({ sellerId: 1, orderId: 1 });
shipmentSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
shipmentSchema.index({ status: 1, lastSyncedAt: 1 }); // tracking sync cron
shipmentSchema.index({ "codRemittance.status": 1, "codRemittance.expectedAt": 1 }); // overdue COD cron

const Shipment = defineModel<IShipment>("Shipment", shipmentSchema);
export { Shipment };
export default Shipment;
