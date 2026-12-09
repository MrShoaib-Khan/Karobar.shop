import { connectDB } from "@/lib/db";
import { conflict, unauthorized } from "@/lib/api/errors";
import { createSessionToken, hashPassword, verifyPassword } from "@/lib/auth";
import { looksLikeEmail, normalizePhone } from "@/lib/phone";
import User, { serializeUser } from "@/models/User";
import type { LoginInput, RegisterInput } from "@/validators/auth";

/** Creates a seller account. Throws 409 when the email or phone is taken. */
export async function registerUser(data: RegisterInput) {
  await connectDB();

  const { fullName, email, phoneNumber, businessName, password } = data;

  const existing = await User.findOne({ $or: [{ email }, { phoneNumber }] }).select("email").lean();
  if (existing) {
    throw existing.email === email
      ? conflict("Email already registered", "EMAIL_ALREADY_EXISTS")
      : conflict("Phone number already registered", "PHONE_ALREADY_EXISTS");
  }

  const user = await User.create({
    fullName,
    email,
    phoneNumber,
    businessName,
    password: await hashPassword(password),
    role: "seller",
    lastLoginAt: new Date(),
  });

  return { token: await createSessionToken(user), user: serializeUser(user) };
}

/** Logs in with an email or a phone number (any common format; normalized to E.164). */
export async function loginUser(data: LoginInput) {
  await connectDB();

  const identifier = data.emailOrPhone.trim();
  const query = looksLikeEmail(identifier)
    ? { email: identifier.toLowerCase() }
    : { phoneNumber: normalizePhone(identifier) ?? identifier };

  const user = await User.findOne(query).select("+password");
  const valid = user ? await verifyPassword(data.password, user.password) : false;
  if (!user || !valid) throw unauthorized("Invalid email/phone or password");
  if (!user.isActive) throw unauthorized("This account is deactivated. Contact support.");

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  return { token: await createSessionToken(user), user: serializeUser(user) };
}
