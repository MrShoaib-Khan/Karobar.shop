import { Schema, type HydratedDocument, type Types } from "mongoose";

import { CITY_ZONES, COURIERS, type CityZone, type Courier } from "@/constants/couriers";
import { PROVINCES, type Province } from "@/constants/geo";

import { defineModel, type Timestamps } from "./shared";

/** Pakistani city reference data (platform-wide). */
export interface ICity extends Timestamps {
  _id: Types.ObjectId;
  name: string;
  /** Unique, lowercase, e.g. "lahore". */
  slug: string;
  province: Province;
  zone: CityZone;
  isRemote: boolean;
  /** Major city (PostEx / Trax coverage). */
  isMajor: boolean;
  /** Alternative spellings for matching ("Pindi", "Rwp"). */
  aliases: string[];
  /** Couriers that deliver here. */
  servicedBy: Courier[];
  /** Courier-specific city codes, e.g. { leopards: "LHE" }. */
  courierCodes: Map<string, string>;
  isActive: boolean;
}

export type CityDoc = HydratedDocument<ICity>;

const citySchema = new Schema<ICity>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    province: { type: String, enum: PROVINCES, required: true },
    zone: { type: String, enum: CITY_ZONES, required: true },
    isRemote: { type: Boolean, default: false },
    isMajor: { type: Boolean, default: false },
    aliases: { type: [{ type: String, trim: true, lowercase: true }], default: [] },
    servicedBy: { type: [{ type: String, enum: COURIERS }], default: () => [...COURIERS] },
    courierCodes: { type: Map, of: String, default: () => new Map() },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

citySchema.index({ slug: 1 }, { unique: true });
citySchema.index({ aliases: 1 });
citySchema.index({ province: 1, name: 1 });

const City = defineModel<ICity>("City", citySchema);
export { City };
export default City;
