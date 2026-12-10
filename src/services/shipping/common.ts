import { Types } from "mongoose";

import { HttpError, notFound, toObjectId } from "@/lib/api";
import type { Actor } from "@/lib/audit";
import { isCourierError } from "@/lib/couriers";
import { Shipment, type IShipment } from "@/models/Shipment";
import type { IActor } from "@/models/shared";

export type Oid = Types.ObjectId | string;
export const oid = (id: Oid) => (typeof id === "string" ? new Types.ObjectId(id) : id);

export const SYSTEM_ACTOR: Actor = { type: "system", id: null };

export const SHIPPING_ERROR_CODES = {
  NOT_BOOKABLE: "NOT_BOOKABLE",
  ALREADY_BOOKED: "ALREADY_BOOKED",
  COURIER_UNAVAILABLE: "COURIER_UNAVAILABLE",
  COURIER_ERROR: "COURIER_ERROR",
  RTO_WARNING: "RTO_WARNING",
  SHIPMENT_LOCKED: "SHIPMENT_LOCKED",
  INVALID_ACTION: "INVALID_ACTION",
} as const;

export const SHIPMENT_LOCKED_MESSAGE = "This parcel is with the courier — no changes possible. Contact courier support for manual intervention (may fail).";
export const RTO_WARNING_MESSAGE = "This order is with the courier. Cancelling now sends the parcel back to you, and the courier charges for the return.";

export function toActorDoc(actor: Actor): IActor {
  const raw = actor.id?.toString();
  const id = raw && /^[0-9a-f]{24}$/i.test(raw) ? new Types.ObjectId(raw) : null;
  return { type: actor.type, id, ...(actor.name ? { name: actor.name } : {}) };
}

export async function loadShipment(sellerId: Oid, shipmentId: string): Promise<IShipment> {
  const id = toObjectId(shipmentId, "Shipment");
  const s = await Shipment.findOne({ _id: id, sellerId: oid(sellerId) }).lean<IShipment>();
  if (!s) throw notFound("Shipment not found");
  return s;
}

/** Courier failures become 502 with the courier's plain message. */
export function courierHttpError(error: unknown): never {
  if (isCourierError(error)) throw new HttpError(502, error.message, { code: SHIPPING_ERROR_CODES.COURIER_ERROR });
  throw error;
}
