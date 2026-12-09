export const PROVINCES = [
  "Punjab",
  "Sindh",
  "Khyber Pakhtunkhwa",
  "Balochistan",
  "Islamabad Capital Territory",
  "Gilgit-Baltistan",
  "Azad Jammu and Kashmir",
] as const;
export type Province = (typeof PROVINCES)[number];

export const DEFAULT_PHONE_REGION = "PK";
export const DEFAULT_TIMEZONE = "Asia/Karachi";
export const CURRENCY = "PKR";

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
