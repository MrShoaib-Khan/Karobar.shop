/** Per-seller shipping settings: pickup address (defaults to the business address), default courier rule, fragile default. */
import { Types } from "mongoose";

import { COURIERS, type Courier } from "@/constants/couriers";
import { notFound } from "@/lib/api";
import { isCourierBookable } from "@/lib/couriers";
import { connectDB } from "@/lib/db";
import { ShippingSettings, type DefaultCourierRule, type IShippingSettings } from "@/models/ShippingSettings";
import { User } from "@/models/User";
import { shippingSettingsSchema, type ShippingSettingsInput } from "@/validators/shipping";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export interface PickupAddressDTO {
  name: string;
  phone: string | null;
  line1: string;
  area: string | null;
  city: string;
}

export interface ShippingSettingsDTO {
  useBusinessAddress: boolean;
  /** The address couriers pick up from (business address when `useBusinessAddress`). */
  pickupAddress: PickupAddressDTO | null;
  /** The business profile address, for the "same as business address" option. */
  businessAddress: PickupAddressDTO | null;
  defaultCourierRule: DefaultCourierRule;
  preferredCourier: Courier | null;
  fragileDefault: boolean;
  defaultWeightGrams: number;
  /** Couriers that can be booked on this server (the rest show "Coming soon" on the live site). */
  bookableCouriers: Courier[];
}

async function businessAddress(sellerId: Oid): Promise<{ address: PickupAddressDTO | null; businessName: string }> {
  const user = await User.findById(oid(sellerId), { businessName: 1, fullName: 1, phoneNumber: 1, businessProfile: 1 }).lean();
  if (!user) throw notFound("Seller not found");
  const p = user.businessProfile;
  const businessName = user.businessName || user.fullName;
  if (!p?.city) return { address: null, businessName };
  return {
    businessName,
    address: { name: businessName, phone: p.contactPhone || user.phoneNumber || null, line1: p.address || p.city, area: null, city: p.city },
  };
}

export async function getShippingSettings(sellerId: Oid): Promise<ShippingSettingsDTO> {
  await connectDB();
  const [doc, business] = await Promise.all([ShippingSettings.findOne({ sellerId: oid(sellerId) }).lean<IShippingSettings>(), businessAddress(sellerId)]);
  const useBusinessAddress = doc?.useBusinessAddress ?? true;
  const own = doc?.pickupAddress
    ? { name: doc.pickupAddress.name || business.businessName, phone: doc.pickupAddress.phone ?? null, line1: doc.pickupAddress.line1, area: doc.pickupAddress.area ?? null, city: doc.pickupAddress.city }
    : null;
  return {
    useBusinessAddress,
    pickupAddress: useBusinessAddress ? business.address ?? own : own ?? business.address,
    businessAddress: business.address,
    defaultCourierRule: doc?.defaultCourierRule ?? "cheapest_cod",
    preferredCourier: doc?.preferredCourier ?? null,
    fragileDefault: doc?.fragileDefault ?? false,
    defaultWeightGrams: doc?.defaultWeightGrams ?? 500,
    bookableCouriers: COURIERS.filter(isCourierBookable),
  };
}

export async function updateShippingSettings(sellerId: Oid, input: ShippingSettingsInput): Promise<ShippingSettingsDTO> {
  const data = shippingSettingsSchema.parse(input);
  await connectDB();
  await ShippingSettings.updateOne(
    { sellerId: oid(sellerId) },
    {
      $set: {
        useBusinessAddress: data.useBusinessAddress,
        pickupAddress: data.pickupAddress ?? null,
        defaultCourierRule: data.defaultCourierRule,
        preferredCourier: data.defaultCourierRule === "preferred" ? data.preferredCourier ?? null : data.preferredCourier ?? null,
        fragileDefault: data.fragileDefault,
        defaultWeightGrams: data.defaultWeightGrams,
      },
    },
    { upsert: true, runValidators: true }
  );
  return getShippingSettings(sellerId);
}

/** The city couriers pick up from ("" when the seller hasn't set one). */
export async function getPickupCity(sellerId: Oid): Promise<string> {
  return (await getShippingSettings(sellerId)).pickupAddress?.city ?? "";
}
