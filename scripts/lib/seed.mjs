import bcrypt from "bcryptjs";
import mongoose from "mongoose";

export const DEMO_PASSWORD = "Demo1234";
export const DEMO_SELLER = { email: "demo@karobar.shop", phoneNumber: "+923001234567" };
export const DEMO_ADMIN = { email: "admin@karobar.shop", phoneNumber: "+923009876543" };

/** Inserts a demo seller and a demo admin (password Demo1234) if they don't exist. */
export async function seedDemoAccounts(uri) {
  const conn = await mongoose.createConnection(uri).asPromise();
  const users = conn.collection("users");
  const password = await bcrypt.hash(DEMO_PASSWORD, 10);
  const now = new Date();
  const base = {
    password,
    isVerified: true,
    phoneVerified: true,
    isActive: true,
    onboarding: { step: "done", completed: true, completedAt: now },
    settings: { confirmSlaHours: 24, autoCancelUnconfirmed: true, codLimit: 50000, lowStockAlerts: true },
    createdAt: now,
    updatedAt: now,
  };
  await users.updateOne(
    { email: DEMO_SELLER.email },
    {
      $setOnInsert: {
        ...base,
        ...DEMO_SELLER,
        fullName: "Ayesha Khan",
        businessName: "Ayesha's Boutique",
        role: "seller",
        businessProfile: { category: "clothing", city: "Lahore", province: "Punjab", address: "Shop 12, Liberty Market", description: "Lawn suits and accessories", timezone: "Asia/Karachi" },
      },
    },
    { upsert: true }
  );
  await users.updateOne(
    { email: DEMO_ADMIN.email },
    { $setOnInsert: { ...base, ...DEMO_ADMIN, fullName: "Founder", businessName: "Karobar HQ", role: "admin", businessProfile: { timezone: "Asia/Karachi" } } },
    { upsert: true }
  );
  await conn.close();
  console.log(`Seeded demo seller ${DEMO_SELLER.email} and admin ${DEMO_ADMIN.email} (password ${DEMO_PASSWORD}).`);
}
