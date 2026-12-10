/** Read side of the Shipping page, the order panel and the label print page. */
import type { Courier } from "@/constants/couriers";
import type { OrderStatus } from "@/constants/orders";
import { courierName } from "@/constants/couriers";
import { escapeRegex, notFound, paginated, toObjectId } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { Order, type IOrder } from "@/models/Order";
import { Shipment, type IShipment } from "@/models/Shipment";
import { User } from "@/models/User";
import { shippingListQuerySchema, type ShippingListQuery, type ShippingTab } from "@/validators/shipping";

import { orderCodAmount, orderWeightGrams, pickCourier } from "./booking";
import { loadShipment, oid, type Oid } from "./common";
import { DONE_STATUSES, IN_TRANSIT_STATUSES, PRE_PICKUP_SHIPMENT_STATUSES, PROBLEM_STATUSES, toShipmentDTO, type ShipmentDTO } from "./dto";
import { quoteRates } from "./rates";
import { getShippingSettings } from "./settings";

const BOOKABLE: OrderStatus[] = ["confirmed", "processing"];

export interface ToBookRowDTO {
  orderId: string;
  orderNumber: string;
  customerName: string;
  city: string;
  total: number;
  paymentMethod: IOrder["paymentMethod"];
  codAmount: number;
  itemsCount: number;
  weightGrams: number;
  status: IOrder["status"];
  createdAt: string;
  /** Cheapest courier per the seller's rule, final price only. Null when none delivers there. */
  cheapest: { courier: Courier; courierName: string; total: number } | null;
  unavailableReason: string | null;
}

export type ShippingTabCounts = Record<ShippingTab, number>;

export interface ShippingListDTO {
  tab: ShippingTab;
  orders: ToBookRowDTO[] | null;
  shipments: ShipmentDTO[] | null;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: ShippingTabCounts;
}

function shipmentTabFilter(tab: Exclude<ShippingTab, "to_book">): Record<string, unknown> {
  switch (tab) {
    case "booked":
      return { isActive: true, status: { $in: PRE_PICKUP_SHIPMENT_STATUSES } };
    case "in_transit":
      return { isActive: true, status: { $in: IN_TRANSIT_STATUSES } };
    case "problems":
      // A lost parcel stays a problem until the courier decides its claim.
      return {
        isActive: true,
        $or: [
          { status: { $in: PROBLEM_STATUSES.filter((st) => st !== "lost") } },
          { status: "lost", claimResolvedAt: null },
          { weightAdjustment: { $gt: 0 }, status: { $in: IN_TRANSIT_STATUSES } },
        ],
      };
    case "delivered":
      return { $or: [{ status: { $in: DONE_STATUSES } }, { status: "lost", claimResolvedAt: { $ne: null } }] };
  }
}

const toBookFilter = (sellerId: Oid) => ({ sellerId: oid(sellerId), status: { $in: BOOKABLE }, shipmentId: null });

/** Shipping page lists: orders to book, or shipments per tab, with counts for every tab. */
export async function listShipping(sellerId: Oid, query: ShippingListQuery = {}): Promise<ShippingListDTO> {
  const q = shippingListQuerySchema.parse(query);
  await connectDB();
  const sid = oid(sellerId);
  const search = q.search ? new RegExp(escapeRegex(q.search), "i") : null;

  const [toBook, booked, inTransit, problems, delivered] = await Promise.all([
    Order.countDocuments(toBookFilter(sellerId)),
    ...(["booked", "in_transit", "problems", "delivered"] as const).map((t) => Shipment.countDocuments({ sellerId: sid, trackingNumber: { $type: "string" }, ...shipmentTabFilter(t) })),
  ]);
  const counts: ShippingTabCounts = { to_book: toBook, booked, in_transit: inTransit, problems, delivered };
  const skip = (q.page - 1) * q.limit;

  if (q.tab === "to_book") {
    const filter = { ...toBookFilter(sellerId), ...(search ? { $or: [{ orderNumber: search }, { "customerSnapshot.name": search }, { "shippingAddress.city": search }] } : {}) };
    const [rows, total, settings] = await Promise.all([
      Order.find(filter, { auditLog: 0, notes: 0, statusHistory: 0 }).sort({ confirmedAt: 1, createdAt: 1 }).skip(skip).limit(q.limit).lean<IOrder[]>(),
      Order.countDocuments(filter),
      getShippingSettings(sellerId),
    ]);
    const orders = await Promise.all(
      rows.map(async (o): Promise<ToBookRowDTO> => {
        const weightGrams = orderWeightGrams(o, settings.defaultWeightGrams);
        const codAmount = orderCodAmount(o);
        const result = await quoteRates({ sellerId, destinationCity: o.shippingAddress?.city ?? "", weightGrams, codAmount, fragile: settings.fragileDefault });
        const courier = pickCourier(result, settings, codAmount);
        const quote = result.quotes.find((x) => x.courier === courier);
        return {
          orderId: o._id.toString(),
          orderNumber: o.orderNumber,
          customerName: o.customerSnapshot?.name ?? "",
          city: o.shippingAddress?.city ?? "",
          total: o.total,
          paymentMethod: o.paymentMethod,
          codAmount,
          itemsCount: (o.items ?? []).reduce((n, i) => n + i.quantity, 0),
          weightGrams,
          status: o.status,
          createdAt: o.createdAt.toISOString(),
          cheapest: quote?.available ? { courier: quote.courier, courierName: courierName(quote.courier), total: quote.total } : null,
          unavailableReason: quote?.available ? null : (result.quotes.find((x) => x.reason)?.reason ?? "No courier delivers here"),
        };
      })
    );
    const { items, ...page } = paginated(orders, total, q);
    void items;
    return { tab: q.tab, orders, shipments: null, ...page, counts };
  }

  const filter: Record<string, unknown> = {
    sellerId: sid,
    trackingNumber: { $type: "string" },
    ...shipmentTabFilter(q.tab),
    ...(search ? { $and: [{ $or: [{ orderNumber: search }, { trackingNumber: search }, { "destination.name": search }, { "destination.city": search }] }] } : {}),
  };
  const sort: Record<string, 1 | -1> = q.tab === "delivered" ? { updatedAt: -1 } : q.tab === "booked" ? { bookedAt: 1 } : { updatedAt: -1 };
  const [rows, total] = await Promise.all([Shipment.find(filter).sort({ ...sort, _id: -1 }).skip(skip).limit(q.limit).lean<IShipment[]>(), Shipment.countDocuments(filter)]);
  const { items, ...page } = paginated(rows, total, q);
  void items;
  return { tab: q.tab, orders: null, shipments: rows.map(toShipmentDTO), ...page, counts };
}

export async function getShipment(sellerId: Oid, shipmentId: string): Promise<ShipmentDTO> {
  await connectDB();
  return toShipmentDTO(await loadShipment(sellerId, shipmentId));
}

/** The live shipment of an order (or the latest cancelled one) plus the history count. */
export async function getOrderShipments(sellerId: Oid, orderId: string): Promise<{ current: ShipmentDTO | null; history: ShipmentDTO[] }> {
  await connectDB();
  const order = await Order.findOne({ _id: toObjectId(orderId, "Order"), sellerId: oid(sellerId) }, { _id: 1, shipmentId: 1 }).lean();
  if (!order) throw notFound("Order not found");
  const rows = await Shipment.find({ sellerId: oid(sellerId), orderId: order._id, trackingNumber: { $type: "string" } }).sort({ createdAt: -1 }).lean<IShipment[]>();
  const current = rows.find((s) => s.isActive !== false) ?? null;
  return { current: current ? toShipmentDTO(current) : null, history: rows.filter((s) => s !== current).map(toShipmentDTO) };
}

export interface LabelDTO {
  shipment: ShipmentDTO;
  seller: { businessName: string; phone: string | null; address: string; city: string };
  orderTotal: number;
  paymentMethod: IOrder["paymentMethod"];
  items: { name: string; quantity: number }[];
}

/** Everything the label / AWB print page needs — seller-scoped (another seller's id → 404). */
export async function getLabelData(sellerId: Oid, shipmentId: string): Promise<LabelDTO> {
  await connectDB();
  const s = await loadShipment(sellerId, shipmentId);
  if (!s.trackingNumber) throw notFound("Shipment not found");
  const [order, user] = await Promise.all([
    Order.findOne({ _id: s.orderId, sellerId: oid(sellerId) }, { total: 1, paymentMethod: 1, items: 1 }).lean<IOrder>(),
    User.findById(oid(sellerId), { businessName: 1, fullName: 1, phoneNumber: 1, businessProfile: 1 }).lean(),
  ]);
  const pickup = s.pickup?.address;
  return {
    shipment: toShipmentDTO(s),
    seller: {
      businessName: user?.businessName || user?.fullName || pickup?.name || "",
      phone: pickup?.phone || user?.businessProfile?.contactPhone || user?.phoneNumber || null,
      address: [pickup?.line1, pickup?.area].filter(Boolean).join(", ") || user?.businessProfile?.address || "",
      city: pickup?.city || user?.businessProfile?.city || "",
    },
    orderTotal: order?.total ?? 0,
    paymentMethod: order?.paymentMethod ?? "cod",
    items: (order?.items ?? []).map((i) => ({ name: i.name, quantity: i.quantity })).filter((i) => i.quantity > 0),
  };
}
