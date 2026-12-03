import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import User from "@/models/User";
import connectDB from "@/lib/db";
import { RegisterInput } from "@/validators/auth";

export async function registerUser(data: RegisterInput) {
  await connectDB();

  const { fullName, email, phoneNumber, businessName, password } =
    data;

  // Check duplicate email or phone
  const existingUser = await User.findOne({
    $or: [
      { email },
      { phoneNumber },
    ],
  });

  if (existingUser) {
    if (existingUser.email === email) {
      throw new Error("EMAIL_ALREADY_EXISTS");
    }

    throw new Error("PHONE_ALREADY_EXISTS");
  }

  // Hash password
  const hashedPassword = await bcrypt.hash(password, 12);

  // Create user
  const user = await User.create({
    fullName,
    email,
    phoneNumber,
    businessName,
    password: hashedPassword,
  });

  // Generate JWT
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }

  const token = jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
    },
    secret,
    {
      expiresIn: "1d",
    }
  );

  return {
    token,
    user: {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      phoneNumber: user.phoneNumber,
      businessName: user.businessName,
      role: user.role,
      isVerified: user.isVerified,
      createdAt: user.createdAt,
    },
  };
}

interface LoginInput {
  emailOrPhone: string;
  password: string;
}

export async function loginUser(data: LoginInput) {
  await connectDB();

  const { emailOrPhone, password } = data;

  const identifier = emailOrPhone.trim();

  // Find user using email or phone number
  const user = await User.findOne({
    $or: [
      { email: identifier.toLowerCase() },
      { phone: identifier },
    ],
  }).select("+password");

  if (!user) {
    throw new Error("INVALID_CREDENTIALS");
  }

  // Compare password
  const isPasswordValid = await bcrypt.compare(
    password,
    user.password
  );

  if (!isPasswordValid) {
    throw new Error("INVALID_CREDENTIALS");
  }

  const JWT_SECRET = process.env.JWT_SECRET;

  if (!JWT_SECRET) {
    throw new Error("JWT_SECRET_MISSING");
  }

  // Generate JWT token
  const token = jwt.sign(
    { userId: user._id.toString() },
    JWT_SECRET,
    { expiresIn: "1d" }
  );

  return {
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
  };
}
