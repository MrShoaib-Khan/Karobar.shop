import { randomInt } from "node:crypto";

import { HttpError, badRequest } from "@/lib/api/errors";
import { hmac, safeEqual } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { sendSms } from "@/lib/sms";
import type { OtpPurpose } from "@/constants/users";
import Otp, { OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS } from "@/models/Otp";

/** Per phone: 3 codes per 10 minutes. Per IP: 10 codes per 10 minutes. */
export const OTP_PHONE_LIMIT = { limit: 3, windowSeconds: 10 * 60 };
export const OTP_IP_LIMIT = { limit: 10, windowSeconds: 10 * 60 };
/** Per IP: wrong/right guesses across all phones (stops spraying codes at many numbers). */
export const OTP_VERIFY_IP_LIMIT = { limit: 30, windowSeconds: 10 * 60 };

export const isProduction = () => process.env.NODE_ENV === "production";

function codeHash(phone: string, purpose: OtpPurpose, code: string): string {
  // Keyed hash: a leaked hash can't be brute-forced over the 10^6 code space without the key.
  return hmac(`${phone}|${purpose}|${code}`, "otp");
}

export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function smsText(code: string, purpose: OtpPurpose): string {
  const what = purpose === "signup" ? "sign-up" : purpose === "login" ? "login" : "verification";
  return `Your Karobar.shop ${what} code is ${code}. It expires in 5 minutes. Don't share it with anyone.`;
}

export interface IssuedOtp {
  phone: string;
  purpose: OtpPurpose;
  expiresAt: Date;
  expiresInSeconds: number;
  /** Only outside production, so the flow can be tested without an SMS gateway. */
  devCode?: string;
}

/**
 * Creates a fresh 6-digit code (replacing any earlier unused one for the same phone + purpose),
 * stores only its hash and sends it by SMS. Rate-limited per phone and per IP.
 */
export async function issueOtp(phone: string, purpose: OtpPurpose, options: { ip?: string | null } = {}): Promise<IssuedOtp> {
  await connectDB();
  const ip = options.ip ?? "unknown";
  await enforceRateLimit(`otp:ip:${ip}`, OTP_IP_LIMIT.limit, OTP_IP_LIMIT.windowSeconds, "Too many codes requested from this network. Please wait a few minutes.");
  await enforceRateLimit(
    `otp:phone:${phone}`,
    OTP_PHONE_LIMIT.limit,
    OTP_PHONE_LIMIT.windowSeconds,
    "Too many codes sent to this number. Please wait 10 minutes and try again."
  );

  const code = generateOtpCode();
  const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000);
  await Otp.deleteMany({ phone, purpose, consumedAt: null });
  const otp = await Otp.create({ phone, purpose, codeHash: codeHash(phone, purpose, code), expiresAt, maxAttempts: OTP_MAX_ATTEMPTS, ip });

  try {
    await sendSms(phone, smsText(code, purpose));
  } catch (error) {
    await Otp.deleteOne({ _id: otp._id });
    throw error;
  }

  const issued: IssuedOtp = { phone, purpose, expiresAt, expiresInSeconds: OTP_TTL_SECONDS };
  if (!isProduction()) issued.devCode = code;
  return issued;
}

/**
 * Checks a code and consumes it on success (one use only).
 * Errors: OTP_EXPIRED (no live code), OTP_TOO_MANY_ATTEMPTS (5 wrong tries), OTP_INVALID (wrong code).
 */
export async function consumeOtp(phone: string, purpose: OtpPurpose, code: string, options: { ip?: string | null } = {}): Promise<void> {
  await connectDB();
  await enforceRateLimit(
    `otp-verify:ip:${options.ip ?? "unknown"}`,
    OTP_VERIFY_IP_LIMIT.limit,
    OTP_VERIFY_IP_LIMIT.windowSeconds,
    "Too many attempts from this network. Please wait a few minutes."
  );

  const now = new Date();
  const latest = await Otp.findOne({ phone, purpose, consumedAt: null, expiresAt: { $gt: now } }).sort({ createdAt: -1 }).lean();
  if (!latest) throw badRequest("This code has expired. Please request a new one.", { code: ["Code expired"] }, "OTP_EXPIRED");

  // Count the attempt atomically so parallel guesses can't exceed the limit.
  const counted = await Otp.findOneAndUpdate(
    { _id: latest._id, consumedAt: null, $expr: { $lt: ["$attempts", "$maxAttempts"] } },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" }
  ).lean();
  if (!counted) {
    throw new HttpError(429, "Too many wrong codes. Please request a new code.", { code: "OTP_TOO_MANY_ATTEMPTS", errors: { code: ["Too many wrong codes"] } });
  }

  if (!safeEqual(counted.codeHash, codeHash(phone, purpose, code))) {
    const left = counted.maxAttempts - counted.attempts;
    if (left <= 0) {
      throw new HttpError(429, "Too many wrong codes. Please request a new code.", { code: "OTP_TOO_MANY_ATTEMPTS", errors: { code: ["Too many wrong codes"] } });
    }
    const message = `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left.`;
    throw badRequest(message, { code: [message] }, "OTP_INVALID");
  }

  const consumed = await Otp.updateOne({ _id: counted._id, consumedAt: null }, { $set: { consumedAt: now } });
  if (consumed.modifiedCount !== 1) throw badRequest("This code was already used. Please request a new one.", { code: ["Code already used"] }, "OTP_EXPIRED");
}
