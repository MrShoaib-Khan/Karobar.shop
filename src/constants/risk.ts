/** Customer risk scoring (per seller). Score 0–100 → level. */
export const RISK_LEVELS = ["low", "medium", "high"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  low: "Low risk",
  medium: "Medium risk",
  high: "High risk",
};

/** Score thresholds: medium from 30, high from 60 (matches the customer page meter). */
export const RISK_MEDIUM_FROM = 30;
export const RISK_HIGH_FROM = 60;

export function riskLevelFor(score: number): RiskLevel {
  if (score >= RISK_HIGH_FROM) return "high";
  if (score >= RISK_MEDIUM_FROM) return "medium";
  return "low";
}

/** Seller rule: ask for advance payment (no COD) from customers at or above this level. */
export const PREPAID_RULE_LEVELS = ["off", "medium", "high"] as const;
export type PrepaidRuleLevel = (typeof PREPAID_RULE_LEVELS)[number];

export const RISK_REASON_CODES = [
  "new_customer",
  "refused",
  "cancelled",
  "returns",
  "serial_returner",
  "disputes",
  "fake_order",
  "high_cod_value",
  "good_history",
] as const;
export type RiskReasonCode = (typeof RISK_REASON_CODES)[number];
