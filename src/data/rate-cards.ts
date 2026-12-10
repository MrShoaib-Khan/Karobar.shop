/**
 * Default courier rate cards from the blueprint (§6 "Courier Rate Cards", "COD Fees",
 * "Return / RTO Charges", "Additional Surcharges"). Every PKR range in the blueprint is turned
 * into its midpoint, e.g. TCS "200–220" → 210. Seeded into `CourierRateCard` on first use
 * (`ensureRateCards()`); the admin edits the DB copy.
 *
 *  - Intercity ("Standard Overnight") slabs are used for both same-zone and cross-zone routes
 *    (the blueprint has one intercity table); zones still differ in delivery days.
 *  - Within-city slabs come from the blueprint's "Within-City Rates" table (up to 2 kg); heavier
 *    same-city parcels add the courier's per-500 g rate on top of the 2 kg price.
 *  - "Extra per KG" → `additionalPer500g` = half the midpoint.
 *  - PostEx publishes custom rates only ("quote after merchant signup") and Trax has no table in
 *    the blueprint: both get a reasonable placeholder card flagged `isEstimated`.
 *  - Fuel surcharge is "dynamic (changes monthly)": 10% placeholder the admin updates.
 *  - GST on courier services: 16% (configurable per card).
 */
import type { Courier, ShippingZone } from "@/constants/couriers";
import { COURIER_INFO } from "@/constants/couriers";

export const REMOTE_AREA_SURCHARGE = 150;
export const FRAGILE_SURCHARGE = 100;
export const DEFAULT_GST_PERCENT = 16;
export const DEFAULT_FUEL_PERCENT = 10;

export interface DayRange {
  min: number;
  max: number;
}

export interface RateCardSeed {
  courier: Courier;
  name: string;
  isEstimated: boolean;
  /** [upToGrams, price] per zone. */
  slabs: Record<ShippingZone, [number, number][]>;
  additionalPer500g: Record<ShippingZone, number>;
  cod: { percent: number; min: number; flat: number };
  fuelSurchargePercent: number;
  remoteAreaSurcharge: number;
  fragileSurcharge: number;
  gstPercent: number;
  supportsCod: boolean;
  payoutCycleDays: number;
  /** % of the forward shipping charge billed when a parcel comes back (RTO). */
  returnChargePercent: number;
  /** Courier lets the seller request a re-attempt through the API/portal (Leopards "Ready for Return"). */
  supportsReattempt: boolean;
  estimatedDays: Record<ShippingZone, DayRange>;
  notes: string;
}

const intercity = (rows: [number, number][]) => ({ same_zone: rows, cross_zone: rows });

export const RATE_CARD_SEEDS: RateCardSeed[] = [
  {
    courier: "tcs",
    name: "TCS Overnight (blueprint default)",
    isEstimated: false,
    slabs: {
      // 200–220, 250–270, 350–370, 400–470, 500–600, 900–1,000
      ...intercity([
        [500, 210],
        [1000, 260],
        [2000, 360],
        [3000, 435],
        [5000, 550],
        [10000, 950],
      ]),
      // 150–180, 200–220, 310–320
      same_city: [
        [500, 165],
        [1000, 210],
        [2000, 315],
      ],
    },
    // Extra per kg 50–100 → 75/kg
    additionalPer500g: { same_city: 38, same_zone: 38, cross_zone: 38 },
    // 1%–3% → 2%, Rs 50 minimum
    cod: { percent: 2, min: 50, flat: 0 },
    fuelSurchargePercent: DEFAULT_FUEL_PERCENT,
    remoteAreaSurcharge: REMOTE_AREA_SURCHARGE,
    fragileSurcharge: FRAGILE_SURCHARGE,
    gstPercent: DEFAULT_GST_PERCENT,
    supportsCod: true,
    payoutCycleDays: COURIER_INFO.tcs.payoutCycleDays,
    returnChargePercent: 50,
    supportsReattempt: false,
    estimatedDays: { same_city: { min: 1, max: 1 }, same_zone: { min: 1, max: 2 }, cross_zone: { min: 2, max: 3 } },
    notes: "Premium, most trusted. Re-attempts through TCS support / account manager.",
  },
  {
    courier: "leopards",
    name: "Leopards Overnight (blueprint default)",
    isEstimated: false,
    slabs: {
      // 170–220, 230–260, 350–450
      ...intercity([
        [500, 195],
        [1000, 245],
        [2000, 400],
      ]),
      // 170–200, 200–230, 280–320
      same_city: [
        [500, 185],
        [1000, 215],
        [2000, 300],
      ],
    },
    // ~100 per kg
    additionalPer500g: { same_city: 50, same_zone: 50, cross_zone: 50 },
    // 1%–1.5% → 1.25%, Rs 100–150 minimum → 125
    cod: { percent: 1.25, min: 125, flat: 0 },
    fuelSurchargePercent: DEFAULT_FUEL_PERCENT,
    remoteAreaSurcharge: REMOTE_AREA_SURCHARGE,
    fragileSurcharge: FRAGILE_SURCHARGE,
    gstPercent: DEFAULT_GST_PERCENT,
    supportsCod: true,
    payoutCycleDays: COURIER_INFO.leopards.payoutCycleDays,
    returnChargePercent: 50,
    supportsReattempt: true,
    estimatedDays: { same_city: { min: 1, max: 2 }, same_zone: { min: 2, max: 3 }, cross_zone: { min: 2, max: 4 } },
    notes: "Best re-attempt window (\"Ready for Return\"). Return charge ~50% of forward shipping, deducted from invoice.",
  },
  {
    courier: "mnp",
    name: "M&P Overnight (blueprint default)",
    isEstimated: false,
    slabs: {
      // 150–245, 210–300, 250–380, 350–550
      ...intercity([
        [500, 198],
        [1000, 255],
        [2000, 315],
        [3000, 450],
      ]),
      // 150, 180, 250
      same_city: [
        [500, 150],
        [1000, 180],
        [2000, 250],
      ],
    },
    // ~190–350 per kg → 270/kg
    additionalPer500g: { same_city: 135, same_zone: 135, cross_zone: 135 },
    // 1%–2% → 1.5%, minimum "included in COD rate"
    cod: { percent: 1.5, min: 0, flat: 0 },
    fuelSurchargePercent: DEFAULT_FUEL_PERCENT,
    remoteAreaSurcharge: REMOTE_AREA_SURCHARGE,
    fragileSurcharge: FRAGILE_SURCHARGE,
    gstPercent: DEFAULT_GST_PERCENT,
    supportsCod: true,
    payoutCycleDays: COURIER_INFO.mnp.payoutCycleDays,
    // "Per contract (usually % of forward cost)" — 50% default, set the contract % here.
    returnChargePercent: 50,
    supportsReattempt: false,
    estimatedDays: { same_city: { min: 1, max: 2 }, same_zone: { min: 2, max: 3 }, cross_zone: { min: 3, max: 5 } },
    notes: "Cheapest for bulk. Return charge per contract — update returnChargePercent.",
  },
  {
    courier: "postex",
    name: "PostEx (estimated — custom rate card)",
    isEstimated: true,
    slabs: {
      ...intercity([
        [500, 190],
        [1000, 240],
        [2000, 340],
        [3000, 420],
        [5000, 540],
        [10000, 920],
      ]),
      same_city: [
        [500, 160],
        [1000, 200],
        [2000, 290],
      ],
    },
    additionalPer500g: { same_city: 40, same_zone: 40, cross_zone: 40 },
    cod: { percent: 1.5, min: 50, flat: 0 },
    fuelSurchargePercent: 0,
    remoteAreaSurcharge: REMOTE_AREA_SURCHARGE,
    fragileSurcharge: FRAGILE_SURCHARGE,
    gstPercent: DEFAULT_GST_PERCENT,
    supportsCod: true,
    payoutCycleDays: COURIER_INFO.postex.payoutCycleDays,
    // "One-way freight only — no extra return fee"
    returnChargePercent: 0,
    supportsReattempt: false,
    estimatedDays: { same_city: { min: 1, max: 2 }, same_zone: { min: 2, max: 3 }, cross_zone: { min: 2, max: 4 } },
    notes: "Placeholder until the PostEx merchant quote arrives. Fastest COD payout, no extra return fee.",
  },
  {
    courier: "trax",
    name: "Trax / Rider (estimated)",
    isEstimated: true,
    slabs: {
      ...intercity([
        [500, 200],
        [1000, 250],
        [2000, 360],
        [3000, 440],
        [5000, 560],
      ]),
      same_city: [
        [500, 140],
        [1000, 175],
        [2000, 245],
      ],
    },
    additionalPer500g: { same_city: 40, same_zone: 50, cross_zone: 50 },
    cod: { percent: 1.5, min: 50, flat: 0 },
    fuelSurchargePercent: DEFAULT_FUEL_PERCENT,
    remoteAreaSurcharge: REMOTE_AREA_SURCHARGE,
    fragileSurcharge: FRAGILE_SURCHARGE,
    gstPercent: DEFAULT_GST_PERCENT,
    supportsCod: true,
    payoutCycleDays: COURIER_INFO.trax.payoutCycleDays,
    returnChargePercent: 50,
    supportsReattempt: false,
    estimatedDays: { same_city: { min: 1, max: 1 }, same_zone: { min: 2, max: 3 }, cross_zone: { min: 3, max: 4 } },
    notes: "Placeholder rates. Good for same-city delivery in major cities.",
  },
];
