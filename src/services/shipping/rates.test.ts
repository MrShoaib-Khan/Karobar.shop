import { describe, expect, it } from "vitest";

import { RATE_CARD_SEEDS } from "@/data/rate-cards";
import { CITY_SEEDS } from "@/data/cities";
import { CourierRateCard } from "@/models/CourierRateCard";

import { resolveCity, routeZone, searchCities } from "./cities";
import { loadRateCards, seedToCard } from "./rate-cards";
import { priceWithCard, quoteRates, slabPrice, toSellerQuotes, volumetricGrams } from "./rates";
import { shippingSeller } from "./test-fixtures";

const card = (courier: string) => seedToCard(RATE_CARD_SEEDS.find((s) => s.courier === courier)!);

describe("city data", () => {
  it("has ~150 cities with provinces, zones and remote flags", () => {
    expect(CITY_SEEDS.length).toBeGreaterThanOrEqual(145);
    expect(new Set(CITY_SEEDS.map((c) => c.slug)).size).toBe(CITY_SEEDS.length);
    const by = (n: string) => CITY_SEEDS.find((c) => c.name === n)!;
    expect(by("Gilgit")).toMatchObject({ isRemote: true, province: "Gilgit-Baltistan" });
    expect(by("Muzaffarabad").isRemote).toBe(true);
    expect(by("Turbat").isRemote).toBe(true);
    expect(by("Wana").isRemote).toBe(true);
    expect(by("Quetta").isRemote).toBe(false);
    expect(by("Karachi")).toMatchObject({ zone: "south", servicedBy: ["tcs", "leopards", "mnp", "postex", "trax"] });
    expect(by("Chiniot").servicedBy).toEqual(["tcs", "leopards", "mnp"]);
  });

  it("resolves aliases and searches by prefix", async () => {
    expect((await resolveCity("Pindi"))?.name).toBe("Rawalpindi");
    expect((await resolveCity("isb"))?.name).toBe("Islamabad");
    expect((await resolveCity("KHI"))?.name).toBe("Karachi");
    expect((await resolveCity("D.G. Khan"))?.name).toBe("Dera Ghazi Khan");
    expect((await resolveCity("lahore "))?.name).toBe("Lahore");
    expect(await resolveCity("Atlantis")).toBeNull();
    expect((await searchCities("fais")).map((c) => c.name)).toContain("Faisalabad");
    expect((await searchCities("pindi"))[0].name).toBe("Rawalpindi");
    expect((await searchCities("", 5)).every((c) => c.isMajor)).toBe(true);
  });

  it("derives route zones", async () => {
    const [lhr, khi, fsd, isb, pindi] = await Promise.all(["Lahore", "Karachi", "Faisalabad", "Islamabad", "Rawalpindi"].map(resolveCity));
    expect(routeZone(lhr!, lhr!)).toBe("same_city");
    expect(routeZone(lhr!, fsd!)).toBe("same_zone");
    expect(routeZone(isb!, pindi!)).toBe("same_zone");
    expect(routeZone(lhr!, khi!)).toBe("cross_zone");
  });
});

describe("rate engine (pure)", () => {
  it("volumetric weight is L×W×H ÷ 5000", () => {
    expect(volumetricGrams({ lengthCm: 30, widthCm: 20, heightCm: 20 })).toBe(2400);
    expect(volumetricGrams(null)).toBe(0);
    expect(volumetricGrams({ lengthCm: 0, widthCm: 20, heightCm: 20 })).toBe(0);
  });

  it("uses slab midpoints, within-city table and per-500 g above the last slab", () => {
    const tcs = card("tcs");
    expect(slabPrice(tcs, "cross_zone", 500)).toBe(210);
    expect(slabPrice(tcs, "cross_zone", 501)).toBe(260);
    expect(slabPrice(tcs, "cross_zone", 2400)).toBe(435);
    expect(slabPrice(tcs, "same_city", 900)).toBe(210);
    expect(slabPrice(tcs, "same_city", 3000)).toBe(315 + 2 * 38);
    const leo = card("leopards");
    expect(slabPrice(leo, "same_zone", 3000)).toBe(400 + 2 * 50);
  });

  it("adds COD fee (with minimum), fuel, remote, fragile and GST", () => {
    const base = { zone: "cross_zone" as const, isRemote: false, weightGrams: 800, codAmount: 3000, fragile: false, markupPercent: 0 };
    // TCS: 260 + COD max(50, 2%×3000=60) + fuel 26 = 346, GST 16% = 55 → 401
    expect(priceWithCard(card("tcs"), base)).toMatchObject({ total: 401, courierCost: 401, breakdown: { base: 260, cod: 60, fuel: 26, gst: 55, markup: 0 } });
    // Leopards COD minimum Rs 125 beats 1.25%
    expect(priceWithCard(card("leopards"), base)!.breakdown.cod).toBe(125);
    // prepaid: no COD fee
    expect(priceWithCard(card("tcs"), { ...base, codAmount: 0 })!.breakdown.cod).toBe(0);
    const remote = priceWithCard(card("tcs"), { ...base, isRemote: true, fragile: true })!;
    expect(remote.breakdown).toMatchObject({ remote: 150, fragile: 100 });
    expect(remote.total).toBe(Math.round((346 + 250) * 1.16));
    // volumetric beats actual
    expect(priceWithCard(card("tcs"), { ...base, dimensionsCm: { lengthCm: 30, widthCm: 20, heightCm: 20 } })).toMatchObject({ chargeableWeightGrams: 2400, breakdown: { base: 435 } });
  });

  it("markup is applied on the courier cost", () => {
    const p = priceWithCard(card("tcs"), { zone: "cross_zone", isRemote: false, weightGrams: 800, codAmount: 3000, fragile: false, markupPercent: 10 })!;
    expect(p).toMatchObject({ courierCost: 401, total: 441, breakdown: { markup: 40 } });
  });
});

describe("quoteRates", () => {
  it("quotes every courier, cheapest first, with within-city vs intercity prices", async () => {
    const { sellerId } = await shippingSeller();
    const r = await quoteRates({ sellerId, destinationCity: "Karachi", weightGrams: 800, codAmount: 3000 });
    expect(r.origin?.name).toBe("Lahore");
    expect(r.zone).toBe("cross_zone");
    expect(r.quotes.map((q) => [q.courier, q.total])).toEqual([
      ["postex", 336],
      ["trax", 377],
      ["mnp", 378],
      ["tcs", 401],
      ["leopards", 458],
    ]);
    expect(r.cheapest).toBe("postex");
    expect(r.cheapestCod).toBe("postex");
    const local = await quoteRates({ sellerId, destinationCity: "lahore", weightGrams: 800, codAmount: 3000 });
    expect(local.zone).toBe("same_city");
    expect(local.quotes.find((q) => q.courier === "tcs")!.total).toBe(338);
    expect(local.quotes.find((q) => q.courier === "tcs")!.estimatedDays).toEqual({ min: 1, max: 1 });
  });

  it("marks couriers that don't serve a city unavailable, adds the remote surcharge", async () => {
    const { sellerId } = await shippingSeller();
    const r = await quoteRates({ sellerId, destinationCity: "Gilgit", weightGrams: 500, codAmount: 2000 });
    const postex = r.quotes.find((q) => q.courier === "postex")!;
    expect(postex).toMatchObject({ available: false, reason: "PostEx doesn't deliver to Gilgit" });
    expect(r.quotes.slice(-2).every((q) => !q.available)).toBe(true);
    const tcs = r.quotes.find((q) => q.courier === "tcs")!;
    expect(tcs.breakdown.remote).toBe(150);
    expect(tcs.estimatedDays).toEqual({ min: 3, max: 5 });
    expect(r.cheapest).not.toBe("postex");

    const unknown = await quoteRates({ sellerId, destinationCity: "Atlantis", weightGrams: 500, codAmount: 0 });
    expect(unknown.quotes.every((q) => !q.available)).toBe(true);
    expect(unknown.cheapest).toBeNull();
    expect(unknown.quotes[0].reason).toContain("We don't know the city");
  });

  it("couriers without COD are skipped for COD parcels", async () => {
    const { sellerId } = await shippingSeller();
    await loadRateCards();
    await CourierRateCard.updateOne({ courier: "postex" }, { $set: { supportsCod: false } });
    const r = await quoteRates({ sellerId, destinationCity: "Karachi", weightGrams: 800, codAmount: 3000 });
    expect(r.quotes.find((q) => q.courier === "postex")).toMatchObject({ available: false, reason: "PostEx doesn't collect cash on delivery" });
    expect(r.cheapestCod).toBe("trax");
    await CourierRateCard.updateOne({ courier: "postex" }, { $set: { supportsCod: true } });
  });

  it("folds the platform markup into the price and hides it from the seller view", async () => {
    const { sellerId } = await shippingSeller({ markupPercent: 10 });
    const r = await quoteRates({ sellerId, destinationCity: "Karachi", weightGrams: 800, codAmount: 3000 });
    const tcs = r.quotes.find((q) => q.courier === "tcs")!;
    expect(tcs).toMatchObject({ courierCost: 401, total: 441 });
    const seller = toSellerQuotes(r);
    const json = JSON.stringify(seller);
    expect(seller.quotes.find((q) => q.courier === "tcs")!.total).toBe(441);
    for (const key of ["courierCost", "markup", "breakdown", "base", "\"gst\"", "markupPercent"]) expect(json).not.toContain(key);
    expect(seller.quotes[0]).toMatchObject({ isCheapest: true, isCheapestCod: true, testMode: true });
  });

  it("seeds rate cards from the blueprint once, PostEx flagged estimated", async () => {
    const cards = await loadRateCards();
    expect([...cards.keys()]).toEqual(["tcs", "leopards", "mnp", "postex", "trax"]);
    expect(cards.get("postex")!.isEstimated).toBe(true);
    expect(cards.get("tcs")!.isEstimated).toBe(false);
    await loadRateCards();
    expect(await CourierRateCard.countDocuments()).toBe(5);
  });
});
