import type { Types } from "mongoose";

import { HttpError, badRequest, conflict, notFound } from "@/lib/api/errors";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { deleteFile, fileUrl, readImageUpload, saveFile } from "@/lib/storage";
import { ONBOARDING_STEPS, type OnboardingStep } from "@/constants/users";
import User, { type IUser } from "@/models/User";
import type {
  AccountInput,
  OnboardingStepInput,
  OperatingHoursInput,
  OrderSettingsInput,
  PasswordChangeInput,
  ProfileInput,
} from "@/validators/settings";

import { consumeOtp } from "./otp";

export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

type SellerId = Types.ObjectId | string;

async function loadSeller(sellerId: SellerId, select?: string) {
  await connectDB();
  const query = User.findOne({ _id: sellerId, role: { $ne: "admin" } });
  if (select) query.select(select);
  const user = await query.lean<IUser>();
  if (!user) throw notFound("Account not found");
  return user;
}

/** Everything the settings page shows. */
export function serializeSettings(user: IUser) {
  const p = user.businessProfile ?? ({} as IUser["businessProfile"]);
  return {
    profile: {
      businessName: user.businessName ?? "",
      category: p.category ?? "",
      description: p.description ?? "",
      city: p.city ?? "",
      province: p.province ?? "",
      address: p.address ?? "",
      contactPhone: p.contactPhone ?? "",
      logoUrl: p.logoFileId ? fileUrl(p.logoFileId) : null,
    },
    operatingHours: p.operatingHours,
    account: {
      fullName: user.fullName,
      email: user.email ?? null,
      phoneNumber: user.phoneNumber,
      phoneVerified: Boolean(user.phoneVerified),
      hasPassword: Boolean(user.password),
    },
    orders: {
      confirmSlaHours: user.settings?.confirmSlaHours,
      codLimit: user.settings?.codLimit,
      autoCancelUnconfirmed: user.settings?.autoCancelUnconfirmed,
      lowStockAlerts: user.settings?.lowStockAlerts,
    },
    onboarding: {
      step: user.onboarding?.step ?? "business",
      completed: Boolean(user.onboarding?.completed),
      completedAt: user.onboarding?.completedAt?.toISOString() ?? null,
    },
    deletionRequestedAt: user.deletionRequestedAt?.toISOString() ?? null,
  };
}

export type SellerSettings = ReturnType<typeof serializeSettings>;

export async function getSettings(sellerId: SellerId): Promise<SellerSettings> {
  return serializeSettings(await loadSeller(sellerId, "+password"));
}

async function update(sellerId: SellerId, set: Record<string, unknown>, unset?: Record<string, 1>): Promise<SellerSettings> {
  await connectDB();
  const user = await User.findOneAndUpdate(
    { _id: sellerId, role: { $ne: "admin" } },
    { $set: set, ...(unset && Object.keys(unset).length ? { $unset: unset } : {}) },
    { returnDocument: "after", runValidators: true }
  )
    .select("+password")
    .lean<IUser>();
  if (!user) throw notFound("Account not found");
  return serializeSettings(user);
}

// ---------------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------------

const stepIndex = (step: OnboardingStep) => ONBOARDING_STEPS.indexOf(step);

/**
 * Saves one wizard step and moves `onboarding.step` forward (never backwards, so going back to
 * edit an earlier step keeps progress). A later step can't be saved before the earlier ones.
 */
export async function saveOnboardingStep(sellerId: SellerId, input: OnboardingStepInput): Promise<SellerSettings> {
  const user = await loadSeller(sellerId);
  const current: OnboardingStep = user.onboarding?.completed ? "done" : (user.onboarding?.step ?? "business");
  if (stepIndex(input.step) > stepIndex(current)) {
    throw new HttpError(409, "Please finish the earlier steps first.", { code: "ONBOARDING_STEP_LOCKED" });
  }

  const set: Record<string, unknown> = {};
  if (input.step === "business") {
    set.businessName = input.businessName;
    set["businessProfile.category"] = input.category;
  } else if (input.step === "location") {
    set["businessProfile.city"] = input.city;
    if (input.province !== undefined) set["businessProfile.province"] = input.province;
    if (input.address !== undefined) set["businessProfile.address"] = input.address;
  }

  const next = ONBOARDING_STEPS[stepIndex(input.step) + 1];
  if (stepIndex(next) > stepIndex(current)) set["onboarding.step"] = next;
  if (next === "done" && !user.onboarding?.completed) {
    set["onboarding.completed"] = true;
    set["onboarding.completedAt"] = new Date();
  }
  return update(sellerId, set);
}

// ---------------------------------------------------------------------------
// Settings sections
// ---------------------------------------------------------------------------

export async function updateProfile(sellerId: SellerId, input: ProfileInput): Promise<SellerSettings> {
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  if (input.businessName !== undefined) set.businessName = input.businessName;
  for (const key of ["category", "description", "city", "province", "address"] as const) {
    if (input[key] !== undefined) set[`businessProfile.${key}`] = input[key];
  }
  if (input.contactPhone !== undefined) {
    if (input.contactPhone) set["businessProfile.contactPhone"] = input.contactPhone;
    else unset["businessProfile.contactPhone"] = 1;
  }
  return update(sellerId, set, unset);
}

export async function updateOperatingHours(sellerId: SellerId, input: OperatingHoursInput): Promise<SellerSettings> {
  return update(sellerId, { "businessProfile.operatingHours": input.operatingHours });
}

export async function updateOrderSettings(sellerId: SellerId, input: OrderSettingsInput): Promise<SellerSettings> {
  const set: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) if (value !== undefined) set[`settings.${key}`] = value;
  return update(sellerId, set);
}

export async function updateAccount(sellerId: SellerId, input: AccountInput): Promise<SellerSettings> {
  const user = await loadSeller(sellerId);
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  if (input.fullName !== undefined) set.fullName = input.fullName;
  if (input.email !== undefined && input.email !== (user.email ?? "")) {
    if (input.email) {
      const taken = await User.exists({ email: input.email, _id: { $ne: user._id } });
      if (taken) throw new HttpError(409, "This email is used by another account.", { code: "EMAIL_ALREADY_EXISTS", errors: { email: ["Already in use"] } });
      set.email = input.email;
    } else {
      unset.email = 1;
    }
    set.isVerified = false;
  }
  return update(sellerId, set, unset);
}

/** Needs the current password when the account has one (OTP-only accounts can set a first password). */
export async function changePassword(sellerId: SellerId, input: PasswordChangeInput): Promise<void> {
  const user = await loadSeller(sellerId, "+password");
  if (user.password) {
    await enforceRateLimit(`password-change:${user._id}`, 10, 15 * 60, "Too many attempts. Please wait a few minutes.");
    if (!input.currentPassword) throw badRequest("Enter your current password", { currentPassword: ["Current password is required"] }, "CURRENT_PASSWORD_REQUIRED");
    if (!(await verifyPassword(input.currentPassword, user.password))) {
      throw badRequest("Your current password is not correct", { currentPassword: ["Wrong password"] }, "WRONG_PASSWORD");
    }
    if (input.currentPassword === input.newPassword) {
      throw badRequest("Choose a password you haven't used here", { newPassword: ["Same as the current password"] }, "SAME_PASSWORD");
    }
  }
  await User.updateOne({ _id: user._id }, { $set: { password: await hashPassword(input.newPassword) } });
}

/** Switches the login phone after the new number is proven with a `verify_phone` code. */
export async function changePhone(sellerId: SellerId, phone: string, code: string, options: { ip?: string | null } = {}): Promise<SellerSettings> {
  const user = await loadSeller(sellerId);
  if (user.phoneNumber === phone) throw badRequest("This is already your phone number.", { phone: ["This is already your number"] }, "SAME_PHONE");
  const taken = await User.exists({ phoneNumber: phone, _id: { $ne: user._id } });
  if (taken) throw conflict("This phone number is used by another account.", "PHONE_ALREADY_EXISTS");
  await consumeOtp(phone, "verify_phone", code, options);
  return update(sellerId, { phoneNumber: phone, phoneVerified: true, phoneVerifiedAt: new Date() });
}

export async function uploadLogo(sellerId: SellerId, file: FormDataEntryValue | null): Promise<SellerSettings> {
  const user = await loadSeller(sellerId);
  const image = await readImageUpload(file, LOGO_MAX_BYTES);
  const saved = await saveFile(image.buffer, { filename: image.filename, contentType: image.contentType, sellerId: user._id, visibility: "public" });
  const result = await update(sellerId, { "businessProfile.logoFileId": saved.id });
  if (user.businessProfile?.logoFileId) await deleteFile(user.businessProfile.logoFileId).catch(() => false);
  return result;
}

export async function removeLogo(sellerId: SellerId): Promise<SellerSettings> {
  const user = await loadSeller(sellerId);
  const result = await update(sellerId, { "businessProfile.logoFileId": null });
  if (user.businessProfile?.logoFileId) await deleteFile(user.businessProfile.logoFileId).catch(() => false);
  return result;
}

/**
 * Marks the account for deletion and deactivates it (the session stops working).
 * An admin anonymises / removes the data later (Phase 4); the request stays on the user record.
 */
export async function requestAccountDeletion(sellerId: SellerId, reason?: string): Promise<{ deletionRequestedAt: string }> {
  await connectDB();
  const now = new Date();
  const user = await User.findOneAndUpdate(
    { _id: sellerId, role: { $ne: "admin" } },
    { $set: { deletionRequestedAt: now, deletionReason: reason || null, isActive: false } },
    { returnDocument: "after" }
  ).lean();
  if (!user) throw notFound("Account not found");
  return { deletionRequestedAt: now.toISOString() };
}
