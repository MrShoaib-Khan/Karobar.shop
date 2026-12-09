export const USER_ROLES = ["seller", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Who performed an action (audit logs, status history). */
export const ACTOR_TYPES = ["seller", "customer", "agent", "system", "admin"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const ONBOARDING_STEPS = ["business", "category", "product", "channel", "done"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const BUSINESS_CATEGORIES = [
  "fashion",
  "beauty",
  "electronics",
  "home",
  "food",
  "health",
  "kids",
  "jewelry",
  "handicrafts",
  "books",
  "sports",
  "other",
] as const;
export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export const OTP_PURPOSES = ["login", "register", "verify_phone"] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const INVITE_STATUSES = ["pending", "accepted", "revoked", "expired"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  "new_order",
  "order_status",
  "low_stock",
  "out_of_stock",
  "return_requested",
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
