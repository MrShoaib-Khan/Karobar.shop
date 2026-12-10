/** Courier rate cards: seeded from the blueprint defaults on first use, admin-editable in the DB. */
import mongoose from "mongoose";

import { COURIERS, SHIPPING_ZONES, VOLUMETRIC_DIVISOR, type Courier, type ShippingZone } from "@/constants/couriers";
import { RATE_CARD_SEEDS, type RateCardSeed } from "@/data/rate-cards";
import { connectDB } from "@/lib/db";
import { CourierRateCard, type ICourierRateCard } from "@/models/CourierRateCard";

/** The fields the rate engine needs (DB card or seed). */
export interface RateCard {
  courier: Courier;
  name: string;
  isEstimated: boolean;
  slabs: { zone: ShippingZone; upToGrams: number; price: number }[];
  additionalPer500g: Partial<Record<ShippingZone, number>>;
  cod: { percent: number; min: number; flat: number };
  fuelSurchargePercent: number;
  remoteAreaSurcharge: number;
  fragileSurcharge: number;
  gstPercent: number;
  volumetricDivisor: number;
  supportsCod: boolean;
  payoutCycleDays: number;
  returnChargePercent: number;
  supportsReattempt: boolean;
  estimatedDays: Partial<Record<ShippingZone, { min: number; max: number }>>;
}

export function seedToCard(seed: RateCardSeed): RateCard {
  return {
    courier: seed.courier,
    name: seed.name,
    isEstimated: seed.isEstimated,
    slabs: SHIPPING_ZONES.flatMap((zone) => seed.slabs[zone].map(([upToGrams, price]) => ({ zone, upToGrams, price }))),
    additionalPer500g: { ...seed.additionalPer500g },
    cod: { ...seed.cod },
    fuelSurchargePercent: seed.fuelSurchargePercent,
    remoteAreaSurcharge: seed.remoteAreaSurcharge,
    fragileSurcharge: seed.fragileSurcharge,
    gstPercent: seed.gstPercent,
    volumetricDivisor: VOLUMETRIC_DIVISOR,
    supportsCod: seed.supportsCod,
    payoutCycleDays: seed.payoutCycleDays,
    returnChargePercent: seed.returnChargePercent,
    supportsReattempt: seed.supportsReattempt,
    estimatedDays: { ...seed.estimatedDays },
  };
}

function docToCard(doc: ICourierRateCard): RateCard {
  return {
    courier: doc.courier,
    name: doc.name,
    isEstimated: Boolean(doc.isEstimated),
    slabs: (doc.slabs ?? []).map((s) => ({ zone: s.zone, upToGrams: s.upToGrams, price: s.price })),
    additionalPer500g: { ...(doc.additionalPer500g ?? {}) },
    cod: { percent: doc.cod?.percent ?? 0, min: doc.cod?.min ?? 0, flat: doc.cod?.flat ?? 0 },
    fuelSurchargePercent: doc.fuelSurchargePercent ?? 0,
    remoteAreaSurcharge: doc.remoteAreaSurcharge ?? 0,
    fragileSurcharge: doc.fragileSurcharge ?? 0,
    gstPercent: doc.gstPercent ?? 0,
    volumetricDivisor: doc.volumetricDivisor || VOLUMETRIC_DIVISOR,
    supportsCod: doc.supportsCod !== false,
    payoutCycleDays: doc.payoutCycleDays ?? 10,
    returnChargePercent: doc.returnChargePercent ?? 50,
    supportsReattempt: Boolean(doc.supportsReattempt),
    estimatedDays: { ...(doc.estimatedDays ?? {}) },
  };
}

const seeded = new Set<string>();

/** Creates the default card for every courier that has none yet. */
export async function ensureRateCards(): Promise<void> {
  await connectDB();
  const db = mongoose.connection.name;
  if (seeded.has(db)) return;
  const existing = new Set<string>(await CourierRateCard.distinct("courier"));
  const missing = RATE_CARD_SEEDS.filter((s) => !existing.has(s.courier));
  if (missing.length) {
    await CourierRateCard.insertMany(
      missing.map((s) => {
        const card = seedToCard(s);
        return { ...card, notes: s.notes, isActive: true, effectiveFrom: new Date(0) };
      })
    );
  }
  seeded.add(db);
}

/** The current active card per courier (latest `effectiveFrom` that has started). */
export async function loadRateCards(now = new Date()): Promise<Map<Courier, RateCard>> {
  await ensureRateCards();
  const docs = await CourierRateCard.find({ isActive: true, effectiveFrom: { $lte: now } }).sort({ effectiveFrom: -1, updatedAt: -1 }).lean<ICourierRateCard[]>();
  const cards = new Map<Courier, RateCard>();
  for (const doc of docs) if (!cards.has(doc.courier)) cards.set(doc.courier, docToCard(doc));
  return new Map(COURIERS.filter((c) => cards.has(c)).map((c) => [c, cards.get(c)!]));
}

export async function getRateCard(courier: Courier): Promise<RateCard | null> {
  return (await loadRateCards()).get(courier) ?? null;
}
