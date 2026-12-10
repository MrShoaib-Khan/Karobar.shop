#!/usr/bin/env node
/**
 * Creates the first admin (or resets an admin's password). There is no admin sign-up in the app.
 *
 *   MONGODB_URI="mongodb+srv://…" node scripts/create-admin.mjs --email founder@karobar.shop --password 'S3cure-pass' [--name "Founder"] [--phone 03001234567]
 *
 * Works against any MongoDB the MONGODB_URI points to (Atlas, local, in-memory). An existing admin
 * with that email gets the new password; an existing seller account is never turned into an admin.
 */
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const email = arg("email")?.trim().toLowerCase();
const password = arg("password");
const name = arg("name")?.trim() || "Founder";
const phoneArg = arg("phone")?.replace(/[\s-]/g, "");
const uri = process.env.MONGODB_URI;

const fail = (msg) => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};
if (!uri) fail("Set MONGODB_URI (the database to create the admin in).");
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Pass --email <address>.");
if (!password || password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
  fail("Pass --password with at least 8 characters, an uppercase letter, a lowercase letter and a number.");
}
let phone = null;
if (phoneArg) {
  phone = phoneArg.startsWith("+") ? phoneArg : phoneArg.startsWith("0") ? `+92${phoneArg.slice(1)}` : `+${phoneArg}`;
  if (!/^\+\d{10,15}$/.test(phone)) fail("--phone must look like 03001234567 or +923001234567.");
}

const conn = await mongoose.createConnection(uri).asPromise();
try {
  const users = conn.collection("users");
  const hash = await bcrypt.hash(password, 12);
  const now = new Date();
  const existing = await users.findOne({ email });
  if (existing) {
    if (existing.role !== "admin") fail(`${email} is a seller account. Use another email for the admin.`);
    await users.updateOne({ _id: existing._id }, { $set: { password: hash, isActive: true, fullName: arg("name") ? name : existing.fullName, updatedAt: now } });
    console.log(`✓ Updated admin ${email} (new password set).`);
  } else {
    if (phone && (await users.findOne({ phoneNumber: phone }))) fail(`${phone} already belongs to another account.`);
    await users.insertOne({
      fullName: name,
      email,
      // Admins sign in with email + password; the phone is optional.
      phoneNumber: phone ?? `admin:${email}`,
      businessName: "Karobar HQ",
      password: hash,
      role: "admin",
      isVerified: true,
      phoneVerified: Boolean(phone),
      isActive: true,
      businessProfile: { timezone: "Asia/Karachi" },
      onboarding: { step: "done", completed: true, completedAt: now },
      settings: { confirmSlaHours: 24, autoCancelUnconfirmed: true, codLimit: 50000, lowStockAlerts: true },
      createdAt: now,
      updatedAt: now,
    });
    console.log(`✓ Created admin ${email}. Sign in at /auth/login, then open /admin.`);
  }
} finally {
  await conn.close();
}
