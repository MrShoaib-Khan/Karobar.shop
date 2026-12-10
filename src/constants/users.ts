export const USER_ROLES = ["seller", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Who performed an action (audit logs, status history). */
export const ACTOR_TYPES = ["seller", "customer", "agent", "system", "admin"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

/** Wizard order: business name + category → city/address/logo → first product → connect a channel. */
export const ONBOARDING_STEPS = ["business", "location", "product", "channel", "done"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Common Pakistani small-business categories (onboarding + business profile). */
export const BUSINESS_CATEGORIES = [
  "clothing",
  "shoes",
  "beauty",
  "jewellery",
  "home_decor",
  "electronics_accessories",
  "food_bakery",
  "kids_toys",
  "health",
  "other",
] as const;
export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export const BUSINESS_CATEGORY_LABELS: Record<BusinessCategory, string> = {
  clothing: "Clothing",
  shoes: "Shoes",
  beauty: "Beauty & cosmetics",
  jewellery: "Jewellery",
  home_decor: "Home decor",
  electronics_accessories: "Electronics accessories",
  food_bakery: "Food & bakery",
  kids_toys: "Kids & toys",
  health: "Health",
  other: "Other",
};

export const OTP_PURPOSES = ["login", "signup", "verify_phone"] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const INVITE_STATUSES = ["pending", "accepted", "revoked", "expired"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  "new_order",
  "order_status",
  "low_stock",
  "out_of_stock",
  "return_requested",
  "refund_due",
  "courier_return",
  "cod_overdue",
  "payment_proof",
  "payment_received",
  "handoff",
  "channel_error",
  "invoice",
  "system",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
