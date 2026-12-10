/**
 * Rate engine. `quoteRates()` prices a parcel with every courier:
 *   chargeable weight = max(actual, L×W×H ÷ 5000)  →  slab price for the route zone
 *   + COD fee (% of COD amount, with the courier minimum) + fuel % (on the base)
 *   + remote-area and fragile surcharges, + GST % on all of that = courier cost
 *   + the platform shipping markup (seller's PricingPlan.shippingMarkupPercent) = total.
 * Sellers only ever see the total (`toSellerQuotes`); the breakdown stays internal and is stored
 * on the Shipment.
 */
import { Types } from "mongoose";

import { courierName, type Courier, type ShippingZone } from "@/constants/couriers";
import { isCourierBookable, isCourierLive } from "@/lib/couriers";
import { connectDB } from "@/lib/db";
import { PricingPlan } from "@/models/PricingPlan";

import { resolveCity, routeZone, type CityLite } from "./cities";
import { loadRateCards, type RateCard } from "./rate-cards";
import { getPickupCity } from "./settings";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export interface DimensionsCm {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface QuoteInput {
  sellerId: Oid;
  /** Defaults to the seller's pickup city (shipping settings / business profile). */
  originCity?: string | null;
  destinationCity: string;
  weightGrams: number;
  dimensionsCm?: DimensionsCm | null;
  /** Integer PKR the rider collects (0 for prepaid). */
  codAmount: number;
  fragile?: boolean;
  /** Only quote these couriers. */
  couriers?: Courier[];
  /** Re-quoting an existing shipment: its courier stays usable even if it isn't bookable now. */
  existingShipment?: boolean;
}

export interface QuoteBreakdown {
  base: number;
  cod: number;
  fuel: number;
  remote: number;
  fragile: number;
  gst: number;
  markup: number;
}

/** Internal quote line (contains the courier cost and markup — never send to the seller). */
export interface InternalQuote {
  courier: Courier;
  courierName: string;
  available: boolean;
  reason: string | null;
  /** Not connected on this server (live site): shown as "Coming soon", can't be booked. */
  comingSoon: boolean;
  zone: ShippingZone | null;
  isRemote: boolean;
  estimatedDays: { min: number; max: number } | null;
  actualWeightGrams: number;
  volumetricWeightGrams: number;
  chargeableWeightGrams: number;
  breakdown: QuoteBreakdown;
  courierCost: number;
  total: number;
  supportsCod: boolean;
  isEstimated: boolean;
  payoutCycleDays: number;
  returnChargePercent: number;
  supportsReattempt: boolean;
}

export interface QuoteResult {
  origin: CityLite | null;
  destination: CityLite | null;
  zone: ShippingZone | null;
  markupPercent: number;
  /** Available first, cheapest first. */
  quotes: InternalQuote[];
  cheapest: Courier | null;
  /** Cheapest courier that collects cash on delivery. */
  cheapestCod: Courier | null;
}

/** Volumetric weight in grams: L×W×H (cm) ÷ divisor (kg) × 1000, rounded up. */
export function volumetricGrams(d: DimensionsCm | null | undefined, divisor = 5000): number {
  if (!d || !(d.lengthCm > 0 && d.widthCm > 0 && d.heightCm > 0)) return 0;
  return Math.ceil(((d.lengthCm * d.widthCm * d.heightCm) / divisor) * 1000);
}

/** Slab price for a weight on a zone; above the largest slab, adds the per-500 g rate. */
export function slabPrice(card: Pick<RateCard, "slabs" | "additionalPer500g">, zone: ShippingZone, grams: number): number | null {
  let slabs = card.slabs.filter((s) => s.zone === zone).sort((a, b) => a.upToGrams - b.upToGrams);
  let extraZone = zone;
  if (!slabs.length && zone === "same_city") {
    slabs = card.slabs.filter((s) => s.zone === "same_zone").sort((a, b) => a.upToGrams - b.upToGrams);
    extraZone = "same_zone";
  }
  if (!slabs.length) return null;
  const hit = slabs.find((s) => grams <= s.upToGrams);
  if (hit) return hit.price;
  const last = slabs[slabs.length - 1];
  const extra = card.additionalPer500g[zone] ?? card.additionalPer500g[extraZone] ?? 0;
  return last.price + Math.ceil((grams - last.upToGrams) / 500) * extra;
}

const pct = (amount: number, percent: number) => Math.round((amount * percent) / 100);

export interface PriceContext {
  zone: ShippingZone;
  isRemote: boolean;
  weightGrams: number;
  dimensionsCm?: DimensionsCm | null;
  codAmount: number;
  fragile: boolean;
  markupPercent: number;
}

/** Prices one courier for a route (pure). Null when the card has no slabs for the zone. */
export function priceWithCard(card: RateCard, ctx: PriceContext) {
  const actual = Math.max(1, Math.round(ctx.weightGrams));
  const volumetric = volumetricGrams(ctx.dimensionsCm, card.volumetricDivisor || 5000);
  const chargeable = Math.max(actual, volumetric);
  const base = slabPrice(card, ctx.zone, chargeable);
  if (base === null) return null;
  const cod = ctx.codAmount > 0 ? Math.max(card.cod.min, pct(ctx.codAmount, card.cod.percent)) + card.cod.flat : 0;
  const fuel = pct(base, card.fuelSurchargePercent);
  const remote = ctx.isRemote ? card.remoteAreaSurcharge : 0;
  const fragile = ctx.fragile ? card.fragileSurcharge : 0;
  const subtotal = base + cod + fuel + remote + fragile;
  const gst = pct(subtotal, card.gstPercent);
  const courierCost = subtotal + gst;
  const markup = pct(courierCost, ctx.markupPercent);
  return {
    actualWeightGrams: actual,
    volumetricWeightGrams: volumetric,
    chargeableWeightGrams: chargeable,
    breakdown: { base, cod, fuel, remote, fragile, gst, markup },
    courierCost,
    total: courierCost + markup,
  };
}

/** The seller's platform shipping markup %, 0 without an active plan. */
export async function getShippingMarkupPercent(sellerId: Oid, now = new Date()): Promise<number> {
  await connectDB();
  const plan = await PricingPlan.findOne({ sellerId: oid(sellerId), isActive: true }, { shippingMarkupPercent: 1, validFrom: 1, validUntil: 1 }).lean();
  if (!plan) return 0;
  if (plan.validFrom && plan.validFrom > now) return 0;
  if (plan.validUntil && plan.validUntil < now) return 0;
  return Math.max(0, plan.shippingMarkupPercent ?? 0);
}

const emptyBreakdown = (): QuoteBreakdown => ({ base: 0, cod: 0, fuel: 0, remote: 0, fragile: 0, gst: 0, markup: 0 });

/** Quotes every courier for a parcel. See the file comment for the formula. */
export async function quoteRates(input: QuoteInput): Promise<QuoteResult> {
  const originName = input.originCity?.trim() || (await getPickupCity(input.sellerId));
  const [origin, destination, cards, markupPercent] = await Promise.all([
    resolveCity(originName),
    resolveCity(input.destinationCity),
    loadRateCards(),
    getShippingMarkupPercent(input.sellerId),
  ]);
  const zone = origin && destination ? routeZone(origin, destination) : null;
  const codAmount = Math.max(0, Math.round(input.codAmount || 0));
  const fragile = Boolean(input.fragile);

  const quotes: InternalQuote[] = [];
  for (const [courier, card] of cards) {
    if (input.couriers && !input.couriers.includes(courier)) continue;
    const line: InternalQuote = {
      courier,
      courierName: courierName(courier),
      available: false,
      reason: null,
      comingSoon: false,
      zone,
      isRemote: Boolean(destination?.isRemote),
      estimatedDays: null,
      actualWeightGrams: Math.max(1, Math.round(input.weightGrams)),
      volumetricWeightGrams: volumetricGrams(input.dimensionsCm, card.volumetricDivisor),
      chargeableWeightGrams: 0,
      breakdown: emptyBreakdown(),
      courierCost: 0,
      total: 0,
      supportsCod: card.supportsCod,
      isEstimated: card.isEstimated,
      payoutCycleDays: card.payoutCycleDays,
      returnChargePercent: card.returnChargePercent,
      supportsReattempt: card.supportsReattempt,
    };
    quotes.push(line);

    if (!input.existingShipment && !isCourierBookable(courier)) {
      line.comingSoon = true;
      line.reason = `${line.courierName} is coming soon`;
      continue;
    }
    if (!origin) {
      line.reason = originName ? `We don't know your pickup city "${originName}"` : "Add your pickup city in shipping settings";
      continue;
    }
    if (!destination) {
      line.reason = input.destinationCity?.trim() ? `We don't know the city "${input.destinationCity.trim()}" — pick it from the list` : "Choose the customer's city";
      continue;
    }
    if (!origin.servicedBy.includes(courier)) {
      line.reason = `${line.courierName} doesn't pick up from ${origin.name}`;
      continue;
    }
    if (!destination.servicedBy.includes(courier)) {
      line.reason = `${line.courierName} doesn't deliver to ${destination.name}`;
      continue;
    }
    if (codAmount > 0 && !card.supportsCod) {
      line.reason = `${line.courierName} doesn't collect cash on delivery`;
      continue;
    }
    const priced = priceWithCard(card, { zone: zone!, isRemote: destination.isRemote, weightGrams: input.weightGrams, dimensionsCm: input.dimensionsCm, codAmount, fragile, markupPercent });
    if (!priced) {
      line.reason = `${line.courierName} has no rates for this route`;
      continue;
    }
    const days = card.estimatedDays[zone!] ?? { min: 2, max: 4 };
    Object.assign(line, priced, {
      available: true,
      estimatedDays: destination.isRemote ? { min: days.min + 1, max: days.max + 2 } : { min: days.min, max: days.max },
    });
  }

  quotes.sort((a, b) => Number(b.available) - Number(a.available) || a.total - b.total || a.courier.localeCompare(b.courier));
  const available = quotes.filter((q) => q.available);
  return {
    origin,
    destination,
    zone,
    markupPercent,
    quotes,
    cheapest: available[0]?.courier ?? null,
    cheapestCod: available.find((q) => q.supportsCod)?.courier ?? null,
  };
}

// ---------------------------------------------------------------------------
// Seller-facing shape (no courier cost, no markup, no breakdown amounts)
// ---------------------------------------------------------------------------

export interface SellerQuoteDTO {
  courier: Courier;
  courierName: string;
  available: boolean;
  reason: string | null;
  /** Not connected yet on the live site: shown as "Coming soon", can't be booked. */
  comingSoon: boolean;
  /** Final price the seller pays, integer PKR. */
  total: number;
  estimatedDays: { min: number; max: number } | null;
  chargeableWeightGrams: number;
  volumetricWeightGrams: number;
  /** What the price includes, in plain words ("Cash collection fee", "Remote area"). */
  includes: string[];
  supportsCod: boolean;
  /** The courier's rates are an estimate until its own rate card is set. */
  isEstimated: boolean;
  /** Booked through the test courier (no real courier keys on this server). */
  testMode: boolean;
  /** Days until the courier pays out collected cash. */
  payoutDays: number;
  isCheapest: boolean;
  isCheapestCod: boolean;
}

export interface SellerQuoteResultDTO {
  origin: { name: string; province: string } | null;
  destination: { name: string; province: string; isRemote: boolean } | null;
  zone: ShippingZone | null;
  quotes: SellerQuoteDTO[];
  cheapest: Courier | null;
  cheapestCod: Courier | null;
}

export function toSellerQuote(q: InternalQuote, result: Pick<QuoteResult, "cheapest" | "cheapestCod">): SellerQuoteDTO {
  const includes: string[] = [];
  if (q.available) {
    includes.push("Delivery");
    if (q.breakdown.cod > 0) includes.push("Cash collection fee");
    if (q.breakdown.fuel > 0) includes.push("Fuel");
    if (q.breakdown.remote > 0) includes.push("Remote area");
    if (q.breakdown.fragile > 0) includes.push("Fragile handling");
    if (q.breakdown.gst > 0) includes.push("Tax");
  }
  return {
    courier: q.courier,
    courierName: q.courierName,
    available: q.available,
    reason: q.reason,
    comingSoon: q.comingSoon,
    total: q.total,
    estimatedDays: q.estimatedDays,
    chargeableWeightGrams: q.chargeableWeightGrams,
    volumetricWeightGrams: q.volumetricWeightGrams,
    includes,
    supportsCod: q.supportsCod,
    isEstimated: q.isEstimated,
    testMode: !isCourierLive(q.courier),
    payoutDays: q.payoutCycleDays,
    isCheapest: q.available && q.courier === result.cheapest,
    isCheapestCod: q.available && q.courier === result.cheapestCod,
  };
}

/** Why nothing can be booked: the most specific reason, else that no courier is connected yet. */
export function noCourierReason(quotes: Pick<InternalQuote, "reason" | "comingSoon">[]): string {
  const specific = quotes.find((q) => q.reason && !q.comingSoon)?.reason;
  if (specific) return specific;
  if (quotes.length > 0 && quotes.every((q) => q.comingSoon)) return "No courier is connected yet — deliver it yourself";
  return "No courier delivers to this city — deliver it yourself";
}

export function toSellerQuotes(result: QuoteResult): SellerQuoteResultDTO {
  return {
    origin: result.origin ? { name: result.origin.name, province: result.origin.province } : null,
    destination: result.destination ? { name: result.destination.name, province: result.destination.province, isRemote: result.destination.isRemote } : null,
    zone: result.zone,
    quotes: result.quotes.map((q) => toSellerQuote(q, result)),
    cheapest: result.cheapest,
    cheapestCod: result.cheapestCod,
  };
}
