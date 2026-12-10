/**
 * City reference data: seeding on first use, alias-aware search and resolution
 * ("Pindi" → Rawalpindi, "Isb" → Islamabad), and route zones (same city / same zone / cross zone).
 */
import mongoose from "mongoose";

import type { CityZone, Courier, ShippingZone } from "@/constants/couriers";
import type { Province } from "@/constants/geo";
import { CITY_SEEDS } from "@/data/cities";
import { connectDB } from "@/lib/db";
import { City } from "@/models/City";

export interface CityLite {
  id: string;
  name: string;
  slug: string;
  province: Province;
  zone: CityZone;
  isRemote: boolean;
  isMajor: boolean;
  aliases: string[];
  servicedBy: Courier[];
}

/** Lowercase letters and digits only: "D.G. Khan" → "dgkhan". */
export function cityKey(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]/g, "");
}

const seeded = new Set<string>();
let cache: { db: string; at: number; cities: CityLite[] } | null = null;
const CACHE_MS = 60_000;

/** Inserts the default cities that are missing (by slug). Runs once per process and database. */
export async function ensureCities(): Promise<void> {
  await connectDB();
  const db = mongoose.connection.name;
  if (seeded.has(db)) return;
  await City.bulkWrite(
    CITY_SEEDS.map((c) => ({
      updateOne: {
        filter: { slug: c.slug },
        update: { $setOnInsert: { ...c, isActive: true } },
        upsert: true,
      },
    })),
    { ordered: false }
  );
  seeded.add(db);
}

/** Every active city (cached for a minute). */
export async function loadCities(): Promise<CityLite[]> {
  await ensureCities();
  const db = mongoose.connection.name;
  if (cache && cache.db === db && Date.now() - cache.at < CACHE_MS) return cache.cities;
  const rows = await City.find({ isActive: true }).sort({ name: 1 }).lean();
  const cities: CityLite[] = rows.map((c) => ({
    id: c._id.toString(),
    name: c.name,
    slug: c.slug,
    province: c.province,
    zone: c.zone,
    isRemote: Boolean(c.isRemote),
    isMajor: Boolean(c.isMajor),
    aliases: c.aliases ?? [],
    servicedBy: (c.servicedBy ?? []) as Courier[],
  }));
  cache = { db, at: Date.now(), cities };
  return cities;
}

/** Drops the in-memory city cache (after admin edits, in tests). */
export function clearCityCache(): void {
  cache = null;
}

function score(city: CityLite, q: string): number | null {
  const name = cityKey(city.name);
  const aliases = city.aliases.map(cityKey);
  if (name === q || city.slug.replace(/-/g, "") === q) return 0;
  if (aliases.includes(q)) return 1;
  if (name.startsWith(q)) return 2;
  if (aliases.some((a) => a.startsWith(q))) return 3;
  if (q.length >= 3 && name.includes(q)) return 4;
  return null;
}

/** Cities matching a typed query (name, alias, prefix), best match first. Empty query → major cities. */
export async function searchCities(query: string, limit = 10): Promise<CityLite[]> {
  const cities = await loadCities();
  const q = cityKey(query ?? "");
  if (!q) return cities.filter((c) => c.isMajor).slice(0, limit);
  return cities
    .map((c) => ({ c, s: score(c, q) }))
    .filter((x): x is { c: CityLite; s: number } => x.s !== null)
    .sort((a, b) => a.s - b.s || Number(b.c.isMajor) - Number(a.c.isMajor) || a.c.name.localeCompare(b.c.name))
    .slice(0, limit)
    .map((x) => x.c);
}

/** Exact match on name, slug or alias ("Pindi", "rawalpindi", "RWP"). Null when unknown. */
export async function resolveCity(name: string | null | undefined): Promise<CityLite | null> {
  if (!name) return null;
  const q = cityKey(name);
  if (!q) return null;
  const cities = await loadCities();
  return cities.find((c) => { const s = score(c, q); return s !== null && s <= 1; }) ?? null;
}

/** Rate zone between two cities. */
export function routeZone(origin: Pick<CityLite, "slug" | "zone">, destination: Pick<CityLite, "slug" | "zone">): ShippingZone {
  if (origin.slug === destination.slug) return "same_city";
  return origin.zone === destination.zone ? "same_zone" : "cross_zone";
}
