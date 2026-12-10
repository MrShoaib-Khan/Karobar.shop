import { Schema, type HydratedDocument, type Types } from "mongoose";

import { BUSINESS_CATEGORIES, ONBOARDING_STEPS, USER_ROLES, type OnboardingStep, type UserRole } from "@/constants/users";
import { DEFAULT_COD_LIMIT, DEFAULT_CONFIRM_SLA_HOURS } from "@/constants/orders";
import { DEFAULT_TIMEZONE, PROVINCES } from "@/constants/geo";

import { defineModel, operatingHoursSchema, type IOperatingHours, type Timestamps } from "./shared";

export interface IBusinessProfile {
  logoFileId?: Types.ObjectId | null;
  category?: string;
  description?: string;
  city?: string;
  province?: string;
  address?: string;
  /** Public contact number shown to customers (E.164). */
  contactPhone?: string;
  operatingHours: IOperatingHours;
  timezone: string;
}

export interface IOnboarding {
  step: OnboardingStep;
  completed: boolean;
  completedAt?: Date | null;
}

export interface ISellerSettings {
  /** Hours before an unconfirmed order is auto-cancelled. */
  confirmSlaHours: number;
  autoCancelUnconfirmed: boolean;
  /** Max COD order value in PKR. */
  codLimit: number;
  lowStockAlerts: boolean;
}

export interface IUser extends Timestamps {
  _id: Types.ObjectId;
  fullName: string;
  /** Optional for phone-OTP sign-ups; unique when present. */
  email?: string | null;
  /** E.164, unique. */
  phoneNumber: string;
  businessName: string;
  /** bcrypt hash; `select: false`. Optional for phone-OTP sign-ups. */
  password?: string;
  role: UserRole;
  /** Email verified. */
  isVerified: boolean;
  phoneVerified: boolean;
  phoneVerifiedAt?: Date | null;
  isActive: boolean;
  businessProfile: IBusinessProfile;
  onboarding: IOnboarding;
  settings: ISellerSettings;
  /** Set when the seller was created through an admin invite. */
  inviteId?: Types.ObjectId | null;
  lastLoginAt?: Date | null;
  /** Set when the seller asks to delete their account; an admin processes it (Phase 4). */
  deletionRequestedAt?: Date | null;
  deletionReason?: string | null;
  /** Notification preferences (Phase 4A): in-app is always on; email per group, daily digest. */
  notificationPrefs?: INotificationPrefs | null;
  /** Suspended by an admin: can't log in or use the APIs until reactivated (isActive is false too). */
  suspendedAt?: Date | null;
  suspendedReason?: string | null;
  /** The deletion request was processed: personal data anonymised (financial records kept). */
  deletedAt?: Date | null;
}

export interface INotificationPrefs {
  /** Email on/off per notification group (see services/notifications/types); missing keys use the defaults. */
  email?: Record<string, boolean> | null;
  dailyDigest: boolean;
  /** PK day (YYYY-MM-DD) the last digest went out; claimed atomically by the digest cron. */
  lastDigestOn?: string | null;
}

export type UserDoc = HydratedDocument<IUser>;

const businessProfileSchema = new Schema<IBusinessProfile>(
  {
    logoFileId: { type: Schema.Types.ObjectId, default: null },
    category: { type: String, enum: [...BUSINESS_CATEGORIES, ""], default: "" },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    city: { type: String, trim: true, maxlength: 100, default: "" },
    province: { type: String, enum: [...PROVINCES, ""], default: "" },
    address: { type: String, trim: true, maxlength: 300, default: "" },
    contactPhone: { type: String, trim: true },
    operatingHours: { type: operatingHoursSchema, default: () => ({}) },
    timezone: { type: String, default: DEFAULT_TIMEZONE },
  },
  { _id: false }
);

const userSchema = new Schema<IUser>(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, lowercase: true, trim: true, maxlength: 254 },
    phoneNumber: { type: String, required: true, trim: true },
    businessName: { type: String, trim: true, maxlength: 100, default: "" },
    password: { type: String, select: false },
    role: { type: String, enum: USER_ROLES, default: "seller" },
    isVerified: { type: Boolean, default: false },
    phoneVerified: { type: Boolean, default: false },
    phoneVerifiedAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    businessProfile: { type: businessProfileSchema, default: () => ({}) },
    onboarding: {
      step: { type: String, enum: ONBOARDING_STEPS, default: "business" },
      completed: { type: Boolean, default: false },
      completedAt: { type: Date, default: null },
    },
    settings: {
      confirmSlaHours: { type: Number, min: 1, max: 24 * 14, default: DEFAULT_CONFIRM_SLA_HOURS },
      autoCancelUnconfirmed: { type: Boolean, default: true },
      codLimit: { type: Number, min: 0, default: DEFAULT_COD_LIMIT },
      lowStockAlerts: { type: Boolean, default: true },
    },
    inviteId: { type: Schema.Types.ObjectId, ref: "Invite", default: null },
    lastLoginAt: { type: Date, default: null },
    deletionRequestedAt: { type: Date, default: null },
    deletionReason: { type: String, trim: true, maxlength: 500, default: null },
    notificationPrefs: {
      email: { type: Schema.Types.Mixed, default: null },
      dailyDigest: { type: Boolean, default: false },
      lastDigestOn: { type: String, default: null },
    },
    suspendedAt: { type: Date, default: null },
    suspendedReason: { type: String, trim: true, maxlength: 500, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
userSchema.index({ phoneNumber: 1 }, { unique: true });
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ deletionRequestedAt: 1 }, { partialFilterExpression: { deletionRequestedAt: { $type: "date" } } });

/** Fields safe to send to the client. */
export function serializeUser(user: Pick<IUser, "_id" | "fullName" | "email" | "phoneNumber" | "businessName" | "role" | "isVerified" | "phoneVerified" | "businessProfile" | "onboarding" | "settings" | "createdAt">) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email ?? null,
    phoneNumber: user.phoneNumber,
    businessName: user.businessName,
    role: user.role === ("user" as UserRole) ? "seller" : user.role,
    isVerified: user.isVerified,
    phoneVerified: user.phoneVerified ?? false,
    businessProfile: user.businessProfile
      ? {
          ...user.businessProfile,
          logoFileId: user.businessProfile.logoFileId?.toString() ?? null,
          logoUrl: user.businessProfile.logoFileId ? `/api/files/${user.businessProfile.logoFileId.toString()}` : null,
        }
      : null,
    onboarding: user.onboarding,
    settings: user.settings,
    createdAt: user.createdAt,
  };
}

export type SerializedUser = ReturnType<typeof serializeUser>;

const User = defineModel<IUser>("User", userSchema);
export { User };
export default User;
