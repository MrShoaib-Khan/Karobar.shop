import mongoose from "mongoose";

import { connectDB } from "@/lib/db";
import { conflict, HttpError, unauthorized } from "@/lib/api/errors";
import { SUSPENDED_MESSAGE, createSessionToken, hashPassword, verifyPassword, type Session } from "@/lib/auth";
import { looksLikeEmail, normalizePhone } from "@/lib/phone";
import User, { serializeUser, type IUser } from "@/models/User";
import type { LoginInput, OtpRequestInput, SignupInput } from "@/validators/auth";

import { acceptInvite, findUsableInvite } from "./invites";
import { consumeOtp, issueOtp } from "./otp";

type AuthUser = Pick<IUser, "_id" | "role" | "onboarding">;

/** Where to send a user right after logging in or signing up. */
export function homeFor(user: AuthUser): string {
  if (user.role === "admin") return "/admin";
  return user.onboarding?.completed ? "/dashboard" : "/dashboard/onboarding";
}

function inactiveError(user: Pick<IUser, "deletionRequestedAt" | "suspendedAt">) {
  if (user.suspendedAt) return new HttpError(401, SUSPENDED_MESSAGE, { code: "ACCOUNT_SUSPENDED" });
  return user.deletionRequestedAt
    ? unauthorized("This account is scheduled for deletion. Contact support if you want to keep it.")
    : unauthorized("This account is deactivated. Contact support.");
}

async function issueSession(doc: IUser | mongoose.HydratedDocument<IUser>) {
  // Plain object: spreading a hydrated sub-document would also copy its internals (and session).
  const user = doc instanceof mongoose.Document ? (doc.toObject() as IUser) : doc;
  return { token: await createSessionToken(user), user: serializeUser(user), redirectTo: homeFor(user) };
}

export const accountNotFound = () =>
  new HttpError(404, "No account uses this number yet. Sign up instead?", { code: "ACCOUNT_NOT_FOUND", errors: { phone: ["No account with this number"] } });
export const phoneTaken = () =>
  conflict("This phone number already has an account. Please log in instead.", "PHONE_ALREADY_EXISTS");
export const emailTaken = () => conflict("This email already has an account. Please log in instead.", "EMAIL_ALREADY_EXISTS");

/**
 * Sends an OTP after checking the purpose makes sense:
 * login → the number must have an active account; signup → it must be free;
 * verify_phone → a logged-in seller adding a number nobody else uses.
 */
export async function requestOtp(input: OtpRequestInput, options: { ip?: string | null; session?: Session | null } = {}) {
  await connectDB();
  const { phone, purpose } = input;
  const owner = await User.findOne({ phoneNumber: phone }).select("_id isActive deletionRequestedAt suspendedAt").lean();

  if (purpose === "login") {
    if (!owner) throw accountNotFound();
    if (!owner.isActive) throw inactiveError(owner);
  } else if (purpose === "signup") {
    if (owner) throw withField(phoneTaken(), "phone", "Already registered");
  } else {
    if (!options.session) throw unauthorized();
    if (owner && owner._id.toString() !== options.session.userId) throw withField(phoneTaken(), "phone", "Used by another account");
    if (owner) throw new HttpError(400, "This is already your phone number.", { code: "SAME_PHONE", errors: { phone: ["This is already your number"] } });
  }

  return issueOtp(phone, purpose, { ip: options.ip });
}

function withField(error: HttpError, field: string, message: string): HttpError {
  return new HttpError(error.status, error.message, { code: error.code, errors: { [field]: [message] } });
}

/** Log in with an SMS code. Proving the number also marks it verified. */
export async function loginWithOtp(phone: string, code: string, options: { ip?: string | null } = {}) {
  await connectDB();
  const user = await User.findOne({ phoneNumber: phone });
  if (!user) throw accountNotFound();
  await consumeOtp(phone, "login", code, options);
  if (!user.isActive) throw inactiveError(user);

  const now = new Date();
  user.lastLoginAt = now;
  if (!user.phoneVerified) {
    user.phoneVerified = true;
    user.phoneVerifiedAt = now;
  }
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now, phoneVerified: true, phoneVerifiedAt: user.phoneVerifiedAt ?? now } });
  return issueSession(user);
}

/**
 * Creates a seller whose phone is verified by the sign-up OTP. With an invite token, the invite
 * must be pending and unexpired; its plan becomes the seller's PricingPlan (one transaction).
 */
export async function signupWithOtp(input: SignupInput, options: { ip?: string | null } = {}) {
  await connectDB();
  const invite = input.inviteToken ? await findUsableInvite(input.inviteToken) : null;

  const existing = await User.findOne({ $or: [{ phoneNumber: input.phone }, ...(input.email ? [{ email: input.email }] : [])] })
    .select("phoneNumber email")
    .lean();
  if (existing) {
    throw existing.phoneNumber === input.phone
      ? withField(phoneTaken(), "phone", "Already registered")
      : withField(emailTaken(), "email", "Already registered");
  }

  await consumeOtp(input.phone, "signup", input.code, options);

  const now = new Date();
  const passwordHash = input.password ? await hashPassword(input.password) : undefined;
  const result: { user?: mongoose.HydratedDocument<IUser> } = {};

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const [user] = await User.create(
        [
          {
            fullName: input.fullName,
            businessName: input.businessName,
            phoneNumber: input.phone,
            ...(input.email ? { email: input.email } : {}),
            ...(passwordHash ? { password: passwordHash } : {}),
            role: "seller",
            phoneVerified: true,
            phoneVerifiedAt: now,
            inviteId: invite?._id ?? null,
            lastLoginAt: now,
          },
        ],
        { session }
      );
      if (invite) await acceptInvite(invite, user._id, { session, ip: options.ip });
      result.user = user;
    });
  } finally {
    await session.endSession();
  }

  return issueSession(result.user!);
}

/** Logs in with an email or a phone number (any common format; normalized to E.164) and a password. */
export async function loginUser(data: LoginInput) {
  await connectDB();

  const identifier = data.emailOrPhone.trim();
  const query = looksLikeEmail(identifier)
    ? { email: identifier.toLowerCase() }
    : { phoneNumber: normalizePhone(identifier) ?? identifier };

  const user = await User.findOne(query).select("+password");
  const valid = user ? await verifyPassword(data.password, user.password) : false;
  if (!user || !valid) {
    if (user && !user.password) {
      throw unauthorized("This account has no password yet. Log in with a code sent to your phone.");
    }
    throw unauthorized("Invalid email/phone or password");
  }
  if (!user.isActive) throw inactiveError(user);

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  return issueSession(user);
}
