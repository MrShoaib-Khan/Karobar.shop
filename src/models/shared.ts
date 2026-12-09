import { Schema, model, models, type Model, type Types } from "mongoose";

import { ACTOR_TYPES, type ActorType } from "@/constants/users";
import { WEEKDAYS, type Weekday } from "@/constants/geo";

/** Registers a model once (safe with Next.js hot reload): `models.X || model(...)`. */
export function defineModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (models[name] as Model<T> | undefined) ?? model<T>(name, schema);
}

export interface Timestamps {
  createdAt: Date;
  updatedAt: Date;
}

export type ObjectId = Types.ObjectId;

// ---------------------------------------------------------------------------
// Actor + audit log
// ---------------------------------------------------------------------------

export interface IActor {
  type: ActorType;
  id?: Types.ObjectId | null;
  name?: string;
}

export const actorSchema = new Schema<IActor>(
  {
    type: { type: String, enum: ACTOR_TYPES, required: true },
    id: { type: Schema.Types.ObjectId, default: null },
    name: { type: String, trim: true },
  },
  { _id: false }
);

export interface IAuditEntry {
  at: Date;
  actor: IActor;
  action: string;
  changes?: Record<string, { from?: unknown; to?: unknown }>;
  note?: string;
}

export const auditEntrySchema = new Schema<IAuditEntry>(
  {
    at: { type: Date, default: Date.now, required: true },
    actor: { type: actorSchema, required: true },
    action: { type: String, required: true, trim: true },
    changes: { type: Schema.Types.Mixed },
    note: { type: String, trim: true },
  },
  { _id: false }
);

// ---------------------------------------------------------------------------
// Address / location / dimensions
// ---------------------------------------------------------------------------

export interface ILocationPin {
  lat: number;
  lng: number;
  label?: string;
  address?: string;
}

export const locationPinSchema = new Schema<ILocationPin>(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    label: { type: String, trim: true },
    address: { type: String, trim: true },
  },
  { _id: false }
);

export interface IAddress {
  label?: string;
  name?: string;
  /** E.164 */
  phone?: string;
  line1: string;
  line2?: string;
  area?: string;
  city: string;
  cityId?: Types.ObjectId | null;
  province?: string;
  postalCode?: string;
  landmark?: string;
  location?: ILocationPin | null;
}

export const addressSchema = new Schema<IAddress>(
  {
    label: { type: String, trim: true, maxlength: 40 },
    name: { type: String, trim: true, maxlength: 100 },
    phone: { type: String, trim: true },
    line1: { type: String, required: true, trim: true, maxlength: 300 },
    line2: { type: String, trim: true, maxlength: 300 },
    area: { type: String, trim: true, maxlength: 120 },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    cityId: { type: Schema.Types.ObjectId, ref: "City", default: null },
    province: { type: String, trim: true },
    postalCode: { type: String, trim: true, maxlength: 10 },
    landmark: { type: String, trim: true, maxlength: 200 },
    location: { type: locationPinSchema, default: null },
  },
  { _id: false }
);

export interface IDimensions {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export const dimensionsSchema = new Schema<IDimensions>(
  {
    lengthCm: { type: Number, min: 0, default: 0 },
    widthCm: { type: Number, min: 0, default: 0 },
    heightCm: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

// ---------------------------------------------------------------------------
// Operating hours
// ---------------------------------------------------------------------------

export interface IDayHours {
  /** "09:00" (24h, Asia/Karachi) */
  open: string;
  close: string;
  closed: boolean;
}

export type IOperatingHours = Record<Weekday, IDayHours>;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const dayHoursSchema = new Schema<IDayHours>(
  {
    open: { type: String, default: "09:00", match: HHMM },
    close: { type: String, default: "21:00", match: HHMM },
    closed: { type: Boolean, default: false },
  },
  { _id: false }
);

export const operatingHoursSchema = new Schema<IOperatingHours>(
  Object.fromEntries(WEEKDAYS.map((d) => [d, { type: dayHoursSchema, default: () => ({}) }])),
  { _id: false }
);

/** Positive-integer validator for PKR amounts. */
export const integerAmount = {
  validator: Number.isInteger,
  message: "{PATH} must be a whole number of rupees",
};
