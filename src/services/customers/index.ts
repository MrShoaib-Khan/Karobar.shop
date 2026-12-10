/**
 * Customers: per-seller records keyed by phone (`phoneHash`), with phone and address lines
 * encrypted at rest. Stats are derived from orders (`refreshCustomerStats`) and drive segments.
 */
import { Types, type ClientSession } from "mongoose";

import { HttpError, badRequest, conflict, escapeRegex, notFound, paginated, toObjectId } from "@/lib/api";
import { decryptMaybe, encrypt, hashPhone } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { Customer, ENCRYPTED_ADDRESS_FIELDS, type ICustomer } from "@/models/Customer";
import { Order } from "@/models/Order";
import type { IAddress } from "@/models/shared";
import type { AddressDTO } from "@/types/order";
import type { CustomerDTO, CustomerDetailDTO, CustomerListDTO, CustomerSegmentCounts } from "@/types/customer";
import { CUSTOMER_SEGMENTS } from "@/types/customer";
import {
  customerBlockSchema,
  customerCreateSchema,
  customerListQuerySchema,
  customerUpdateSchema,
  type Address,
  type CustomerBlockInput,
  type CustomerCreateInput,
  type CustomerListQuery,
  type CustomerUpdateInput,
} from "@/validators/customers";

import { toOrderSummary } from "../orders/serialize";
import { recomputeRisk } from "../risk";

import { customerSegment, segmentFilter } from "./segments";

export { customerSegment, segmentFilter } from "./segments";

type Oid = Types.ObjectId | string;
const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

// ---------------------------------------------------------------------------
// PII helpers
// ---------------------------------------------------------------------------

/** Address → stored form (line1/line2/landmark encrypted). */
export function encryptAddress(address: Address | AddressDTO): IAddress {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(address)) {
    if (value === undefined || value === null || value === "") continue;
    out[key] = (ENCRYPTED_ADDRESS_FIELDS as readonly string[]).includes(key) ? encrypt(String(value)) : value;
  }
  return out as unknown as IAddress;
}

/** Stored address → plaintext DTO. */
export function decryptAddress(address: IAddress): AddressDTO {
  const plain: AddressDTO = { line1: decryptMaybe(address.line1) ?? "", city: address.city };
  if (address.label) plain.label = address.label;
  if (address.name) plain.name = address.name;
  if (address.phone) plain.phone = address.phone;
  if (address.line2) plain.line2 = decryptMaybe(address.line2) ?? undefined;
  if (address.area) plain.area = address.area;
  if (address.province) plain.province = address.province;
  if (address.postalCode) plain.postalCode = address.postalCode;
  if (address.landmark) plain.landmark = decryptMaybe(address.landmark) ?? undefined;
  return plain;
}

const addressKey = (a: Pick<AddressDTO, "line1" | "city">) => `${a.line1}|${a.city}`.toLowerCase().replace(/\s+/g, " ").trim();

export function customerPhone(customer: Pick<ICustomer, "phone">): string | null {
  return decryptMaybe(customer.phone ?? null);
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

type LeanCustomer = Omit<ICustomer, "addresses"> & { addresses?: IAddress[] };

export function toCustomerDTO(c: LeanCustomer, now = new Date()): CustomerDTO {
  const stats = c.stats ?? ({} as ICustomer["stats"]);
  const delivered = stats.deliveredCount ?? 0;
  const totalSpent = stats.totalSpent ?? 0;
  return {
    id: c._id.toString(),
    name: c.name,
    phone: customerPhone(c),
    email: c.email ?? null,
    addresses: (c.addresses ?? []).map(decryptAddress),
    notes: c.notes ?? "",
    tags: c.tags ?? [],
    riskScore: c.riskScore ?? 0,
    riskFlags: c.riskFlags ?? [],
    status: c.isBlocked ? "blocked" : "active",
    isBlocked: Boolean(c.isBlocked),
    blockedReason: c.blockedReason ?? null,
    blockedAt: c.blockedAt ? new Date(c.blockedAt).toISOString() : null,
    segment: customerSegment({ ordersCount: stats.ordersCount ?? 0, totalSpent, lastOrderAt: stats.lastOrderAt }, now),
    stats: {
      ordersCount: stats.ordersCount ?? 0,
      deliveredCount: delivered,
      cancelledCount: stats.cancelledCount ?? 0,
      returnedCount: stats.returnedCount ?? 0,
      totalSpent,
      averageOrderValue: delivered > 0 ? Math.round(totalSpent / delivered) : 0,
      lastOrderAt: stats.lastOrderAt ? new Date(stats.lastOrderAt).toISOString() : null,
    },
    createdAt: new Date(c.createdAt).toISOString(),
    updatedAt: new Date(c.updatedAt).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export async function findCustomerByPhone(sellerId: Oid, phone: string, options: { session?: ClientSession | null } = {}) {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  return Customer.findOne({ sellerId: oid(sellerId), phoneHash: hashPhone(normalized) }, null, { session: options.session ?? undefined }).lean<ICustomer>();
}

/** Customer by phone for the new-order flow (null when not found). */
export async function lookupCustomerByPhone(sellerId: Oid, phone: string): Promise<CustomerDTO | null> {
  await connectDB();
  const found = await findCustomerByPhone(sellerId, phone);
  return found ? toCustomerDTO(found) : null;
}

/**
 * Finds the seller's customer by phone or creates one (used by `createOrder`/`updateOrder`).
 * Blocked customers are rejected. A new shipping address is remembered on the customer.
 */
export async function resolveCustomerForOrder(
  sellerId: Oid,
  input: { name: string; phone: string; email?: string },
  address: Address | AddressDTO | undefined,
  session: ClientSession
): Promise<ICustomer> {
  const phone = normalizePhone(input.phone);
  if (!phone) throw badRequest("Enter a valid phone number", { "customer.phone": ["Enter a valid phone number"] }, "VALIDATION_ERROR");

  const existing = await findCustomerByPhone(sellerId, phone, { session });
  if (existing) {
    if (existing.isBlocked) {
      throw new HttpError(422, `${existing.name} is blocked${existing.blockedReason ? ` (${existing.blockedReason})` : ""}. Unblock the customer to take orders.`, {
        code: "CUSTOMER_BLOCKED",
        errors: { "customer.phone": ["This customer is blocked"] },
      });
    }
    const set: Record<string, unknown> = {};
    if (!existing.email && input.email) set.email = input.email;
    const push: Record<string, unknown> = {};
    if (address && !(existing.addresses ?? []).some((a) => addressKey(decryptAddress(a)) === addressKey(address))) {
      push.addresses = { $each: [encryptAddress(address)], $slice: -10 };
    }
    if (Object.keys(set).length || Object.keys(push).length) {
      const update: Record<string, unknown> = {};
      if (Object.keys(set).length) update.$set = set;
      if (Object.keys(push).length) update.$push = push;
      await Customer.updateOne({ _id: existing._id }, update, { session });
    }
    return existing;
  }

  const [created] = await Customer.create(
    [
      {
        sellerId: oid(sellerId),
        name: input.name,
        phone: encrypt(phone),
        phoneHash: hashPhone(phone),
        email: input.email ?? null,
        addresses: address ? [encryptAddress(address)] : [],
      },
    ],
    { session }
  );
  return created.toObject();
}

/** Recomputes `Customer.stats` from the customer's orders (call after any order change). */
export async function refreshCustomerStats(sellerId: Oid, customerId: Oid, options: { session?: ClientSession | null } = {}): Promise<void> {
  const session = options.session ?? undefined;
  const [agg] = await Order.aggregate<{
    ordersCount: number;
    deliveredCount: number;
    cancelledCount: number;
    returnedCount: number;
    totalSpent: number;
    lastOrderAt: Date | null;
  }>([
    { $match: { sellerId: oid(sellerId), customerId: oid(customerId) } },
    {
      $group: {
        _id: null,
        ordersCount: { $sum: 1 },
        deliveredCount: { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] } },
        cancelledCount: { $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] } },
        returnedCount: { $sum: { $cond: [{ $in: ["$status", ["return_initiated", "returned"]] }, 1, 0] } },
        totalSpent: { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, "$total", 0] } },
        lastOrderAt: { $max: "$createdAt" },
      },
    },
  ]).session(session ?? null);

  await Customer.updateOne(
    { _id: oid(customerId), sellerId: oid(sellerId) },
    {
      $set: {
        "stats.ordersCount": agg?.ordersCount ?? 0,
        "stats.deliveredCount": agg?.deliveredCount ?? 0,
        "stats.cancelledCount": agg?.cancelledCount ?? 0,
        "stats.returnedCount": agg?.returnedCount ?? 0,
        "stats.totalSpent": agg?.totalSpent ?? 0,
        "stats.lastOrderAt": agg?.lastOrderAt ?? null,
      },
    },
    { session }
  );
  // Every order change re-scores the customer's risk (Phase 3C).
  await recomputeRisk(sellerId, customerId, { session });
}

// ---------------------------------------------------------------------------
// List / detail
// ---------------------------------------------------------------------------

export async function listCustomers(sellerId: Oid, filters: Partial<CustomerListQuery> = {}, now = new Date()): Promise<CustomerListDTO> {
  const query = customerListQuerySchema.parse(filters);
  await connectDB();
  const { page, limit } = query;
  const base: Record<string, unknown> = { sellerId: oid(sellerId) };

  if (query.search) {
    const or: Record<string, unknown>[] = [
      { name: { $regex: escapeRegex(query.search), $options: "i" } },
      { email: { $regex: escapeRegex(query.search), $options: "i" } },
    ];
    const phone = normalizePhone(query.search);
    if (phone) or.push({ phoneHash: hashPhone(phone) });
    base.$or = or;
  }

  const withStatus = { ...base };
  if (query.status === "blocked") withStatus.isBlocked = true;
  if (query.status === "active") withStatus.isBlocked = { $ne: true };

  const filter = query.segment && query.segment !== "all" ? { $and: [withStatus, segmentFilter(query.segment, now)] } : withStatus;

  const [rows, total, counts] = await Promise.all([
    Customer.find(filter)
      .sort({ "stats.lastOrderAt": -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<ICustomer[]>(),
    Customer.countDocuments(filter),
    segmentCounts(base, now),
  ]);

  return { ...paginated(rows.map((c) => toCustomerDTO(c, now)), total, { page, limit }), counts };
}

async function segmentCounts(base: Record<string, unknown>, now: Date): Promise<CustomerSegmentCounts> {
  const [all, blocked, ...perSegment] = await Promise.all([
    Customer.countDocuments(base),
    Customer.countDocuments({ ...base, isBlocked: true }),
    ...CUSTOMER_SEGMENTS.map((s) => Customer.countDocuments({ $and: [base, segmentFilter(s, now)] })),
  ]);
  const counts = { all, blocked } as CustomerSegmentCounts;
  CUSTOMER_SEGMENTS.forEach((s, i) => (counts[s] = perSegment[i]));
  return counts;
}

async function loadCustomer(sellerId: Oid, customerId: string, session?: ClientSession) {
  const id = toObjectId(customerId, "Customer");
  const customer = await Customer.findOne({ _id: id, sellerId: oid(sellerId) }, null, { session }).lean<ICustomer>();
  if (!customer) throw notFound("Customer not found");
  return customer;
}

export async function getCustomer(sellerId: Oid, customerId: string, options: { ordersLimit?: number } = {}): Promise<CustomerDetailDTO> {
  await connectDB();
  const customer = await loadCustomer(sellerId, customerId);
  const orders = await Order.find({ sellerId: oid(sellerId), customerId: customer._id })
    .sort({ createdAt: -1 })
    .limit(options.ordersLimit ?? 50)
    .select({ auditLog: 0, notes: 0, statusHistory: 0 })
    .lean();
  return { customer: toCustomerDTO(customer), orders: orders.map(toOrderSummary) };
}

// ---------------------------------------------------------------------------
// Create / update / block
// ---------------------------------------------------------------------------

function duplicatePhone(): HttpError {
  return new HttpError(409, "A customer with this phone number already exists", {
    code: "DUPLICATE",
    errors: { phone: ["A customer with this phone number already exists"] },
  });
}

export async function createCustomer(sellerId: Oid, raw: CustomerCreateInput): Promise<CustomerDTO> {
  const input = customerCreateSchema.parse(raw);
  await connectDB();
  if (await findCustomerByPhone(sellerId, input.phone)) throw duplicatePhone();
  try {
    const created = await Customer.create({
      sellerId: oid(sellerId),
      name: input.name,
      phone: encrypt(input.phone),
      phoneHash: hashPhone(input.phone),
      email: input.email ?? null,
      addresses: (input.addresses ?? []).map(encryptAddress),
      notes: input.notes,
      tags: input.tags ?? [],
    });
    return toCustomerDTO(created.toObject());
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw duplicatePhone();
    throw error;
  }
}

export async function updateCustomer(sellerId: Oid, customerId: string, raw: CustomerUpdateInput): Promise<CustomerDTO> {
  const input = customerUpdateSchema.parse(raw);
  await connectDB();
  const customer = await loadCustomer(sellerId, customerId);
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};

  if (input.name !== undefined) set.name = input.name;
  if ("email" in input) set.email = input.email ?? null;
  if (input.notes !== undefined) set.notes = input.notes;
  else if ("notes" in input) unset.notes = 1;
  if (input.tags !== undefined) set.tags = input.tags;
  if (input.addresses !== undefined) set.addresses = input.addresses.map(encryptAddress);
  if (input.phone !== undefined) {
    const hash = hashPhone(input.phone);
    if (hash !== customer.phoneHash) {
      const clash = await Customer.exists({ sellerId: oid(sellerId), phoneHash: hash, _id: { $ne: customer._id } });
      if (clash) throw duplicatePhone();
      set.phone = encrypt(input.phone);
      set.phoneHash = hash;
    }
  }

  const update: Record<string, unknown> = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  if (!Object.keys(update).length) return toCustomerDTO(customer);

  try {
    const updated = await Customer.findOneAndUpdate({ _id: customer._id, sellerId: oid(sellerId) }, update, {
      returnDocument: "after",
      runValidators: true,
    }).lean<ICustomer>();
    if (!updated) throw notFound("Customer not found");
    return toCustomerDTO(updated);
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw duplicatePhone();
    throw error;
  }
}

export async function setCustomerBlocked(
  sellerId: Oid,
  customerId: string,
  raw: CustomerBlockInput
): Promise<CustomerDTO> {
  const input = customerBlockSchema.parse(raw);
  await connectDB();
  const customer = await loadCustomer(sellerId, customerId);
  if (input.blocked && customer.isBlocked) throw conflict("This customer is already blocked", "ALREADY_BLOCKED");
  if (!input.blocked && !customer.isBlocked) throw conflict("This customer isn't blocked", "NOT_BLOCKED");

  const updated = await Customer.findOneAndUpdate(
    { _id: customer._id, sellerId: oid(sellerId) },
    input.blocked
      ? { $set: { isBlocked: true, blockedReason: input.reason ?? null, blockedAt: new Date() } }
      : { $set: { isBlocked: false, blockedReason: null, blockedAt: null } },
    { returnDocument: "after" }
  ).lean<ICustomer>();
  if (!updated) throw notFound("Customer not found");
  return toCustomerDTO(updated);
}
