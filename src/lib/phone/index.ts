import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

import { DEFAULT_PHONE_REGION } from "@/constants/geo";

/**
 * Normalizes a phone number to E.164 (`+923001234567`).
 * Accepts local (`03001234567`), national with spaces/dashes, `0092…` and E.164 input.
 * Returns null when the input is not a valid number.
 */
export function normalizePhone(
  input: string | null | undefined,
  region: CountryCode = DEFAULT_PHONE_REGION
): string | null {
  if (!input) return null;
  let value = input.trim().replace(/[\s\-().]/g, "");
  if (value.startsWith("00")) value = `+${value.slice(2)}`;
  const parsed = parsePhoneNumberFromString(value, region);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

export function isValidPhone(input: string | null | undefined, region: CountryCode = DEFAULT_PHONE_REGION): boolean {
  return normalizePhone(input, region) !== null;
}

/** Formats an E.164 number for display, e.g. `0300 1234567` for Pakistani numbers. */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return e164;
  return parsed.country === DEFAULT_PHONE_REGION ? parsed.formatNational() : parsed.formatInternational();
}

export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
