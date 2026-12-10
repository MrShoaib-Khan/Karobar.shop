import { Schema, type HydratedDocument, type Types } from "mongoose";

import { COURIERS, type Courier } from "@/constants/couriers";

import { defineModel, type Timestamps } from "./shared";

export const DEFAULT_COURIER_RULES = ["cheapest_cod", "cheapest", "preferred"] as const;
export type DefaultCourierRule = (typeof DEFAULT_COURIER_RULES)[number];

export interface IPickupAddress {
  name?: string;
  /** E.164 */
  phone?: string;
  line1: string;
  area?: string;
  city: string;
}

/** Per-seller shipping preferences (one document per seller, created on first save). */
export interface IShippingSettings extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  /** When true (default) the business address from the profile is the pickup address. */
  useBusinessAddress: boolean;
  pickupAddress?: IPickupAddress | null;
  defaultCourierRule: DefaultCourierRule;
  /** Used with `preferred`; falls back to the cheapest COD courier when it can't deliver. */
  preferredCourier?: Courier | null;
  fragileDefault: boolean;
  /** Used when products have no weight. */
  defaultWeightGrams: number;
}

export type ShippingSettingsDoc = HydratedDocument<IShippingSettings>;

const shippingSettingsSchema = new Schema<IShippingSettings>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    useBusinessAddress: { type: Boolean, default: true },
    pickupAddress: {
      type: new Schema<IPickupAddress>(
        {
          name: { type: String, trim: true, maxlength: 100 },
          phone: { type: String, trim: true },
          line1: { type: String, required: true, trim: true, maxlength: 300 },
          area: { type: String, trim: true, maxlength: 120 },
          city: { type: String, required: true, trim: true, maxlength: 100 },
        },
        { _id: false }
      ),
      default: null,
    },
    defaultCourierRule: { type: String, enum: DEFAULT_COURIER_RULES, default: "cheapest_cod" },
    preferredCourier: { type: String, enum: [...COURIERS, null], default: null },
    fragileDefault: { type: Boolean, default: false },
    defaultWeightGrams: { type: Number, default: 500, min: 1, max: 100_000 },
  },
  { timestamps: true, versionKey: false }
);

shippingSettingsSchema.index({ sellerId: 1 }, { unique: true });

const ShippingSettings = defineModel<IShippingSettings>("ShippingSettings", shippingSettingsSchema);
export { ShippingSettings };
export default ShippingSettings;
