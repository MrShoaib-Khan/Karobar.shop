import { Schema, type HydratedDocument, type Types } from "mongoose";

import { COURIERS, SHIPPING_ZONES, VOLUMETRIC_DIVISOR, type Courier, type ShippingZone } from "@/constants/couriers";

import { defineModel, type Timestamps } from "./shared";

export interface IRateSlab {
  zone: ShippingZone;
  /** Upper bound of the slab in grams (inclusive). */
  upToGrams: number;
  /** Integer PKR for this slab. */
  price: number;
}

/** Platform-wide courier tariff (admin-editable, not seller-scoped). */
export interface ICourierRateCard extends Timestamps {
  _id: Types.ObjectId;
  courier: Courier;
  name: string;
  isActive: boolean;
  slabs: IRateSlab[];
  /** PKR per extra 500 g above the largest slab, per zone. */
  additionalPer500g: Partial<Record<ShippingZone, number>>;
  cod: { percent: number; min: number; flat: number };
  fuelSurchargePercent: number;
  /** Flat PKR added for remote-area cities. */
  remoteAreaSurcharge: number;
  volumetricDivisor: number;
  supportsCod: boolean;
  payoutCycleDays: number;
  effectiveFrom: Date;
  notes?: string;
  updatedBy?: Types.ObjectId | null;
}

export type CourierRateCardDoc = HydratedDocument<ICourierRateCard>;

const courierRateCardSchema = new Schema<ICourierRateCard>(
  {
    courier: { type: String, enum: COURIERS, required: true },
    name: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
    slabs: {
      type: [new Schema<IRateSlab>({ zone: { type: String, enum: SHIPPING_ZONES, required: true }, upToGrams: { type: Number, required: true, min: 1 }, price: { type: Number, required: true, min: 0 } }, { _id: false })],
      default: [],
    },
    additionalPer500g: {
      same_city: { type: Number, default: 0 },
      same_zone: { type: Number, default: 0 },
      cross_zone: { type: Number, default: 0 },
    },
    cod: {
      percent: { type: Number, default: 0, min: 0 },
      min: { type: Number, default: 0, min: 0 },
      flat: { type: Number, default: 0, min: 0 },
    },
    fuelSurchargePercent: { type: Number, default: 0, min: 0 },
    remoteAreaSurcharge: { type: Number, default: 0, min: 0 },
    volumetricDivisor: { type: Number, default: VOLUMETRIC_DIVISOR },
    supportsCod: { type: Boolean, default: true },
    payoutCycleDays: { type: Number, default: 10 },
    effectiveFrom: { type: Date, default: Date.now },
    notes: { type: String, trim: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false }
);

courierRateCardSchema.index({ courier: 1, isActive: 1, effectiveFrom: -1 });

const CourierRateCard = defineModel<ICourierRateCard>("CourierRateCard", courierRateCardSchema);
export { CourierRateCard };
export default CourierRateCard;
