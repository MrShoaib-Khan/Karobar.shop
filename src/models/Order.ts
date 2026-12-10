import { Schema, type HydratedDocument, type Types } from "mongoose";

import { ORDER_STATUSES, type OrderStatus } from "@/constants/orders";
import { PAYMENT_METHODS, PAYMENT_STATUSES, type PaymentMethod, type PaymentStatus } from "@/constants/payments";
import { ORDER_CHANNELS, type OrderChannel } from "@/constants/channels";
import { COURIERS, type Courier } from "@/constants/couriers";
import { CURRENCY } from "@/constants/geo";

import {
  actorSchema,
  addressSchema,
  auditEntrySchema,
  defineModel,
  integerAmount,
  type IActor,
  type IAddress,
  type IAuditEntry,
  type Timestamps,
} from "./shared";

export interface IVariantSelection {
  name: string;
  option: string;
}

/** Snapshot of a product at order time (later product edits don't change orders). */
export interface IOrderItem {
  _id: Types.ObjectId;
  productId: Types.ObjectId;
  name: string;
  sku?: string | null;
  imageFileId?: Types.ObjectId | null;
  variantSelection: IVariantSelection[];
  /** Integer PKR incl. variant modifiers. */
  unitPrice: number;
  quantity: number;
  /** unitPrice × quantity */
  lineTotal: number;
  /** Quantity cancelled through a partial cancellation. */
  cancelledQuantity: number;
  /** Quantity returned. */
  returnedQuantity: number;
  weightGrams?: number;
}

export interface IStatusHistoryEntry {
  status: OrderStatus;
  at: Date;
  by: IActor;
  note?: string;
}

export interface IOrderNote {
  _id: Types.ObjectId;
  text: string;
  at: Date;
  by: IActor;
}

export interface IOrder extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  /** `KRB-1001`, unique per seller (see `nextOrderNumber`). */
  orderNumber: string;
  customerId: Types.ObjectId;
  customerSnapshot: { name: string; phone?: string | null; email?: string | null };
  items: IOrderItem[];
  /** Integer PKR amounts. */
  subtotal: number;
  shippingFee: number;
  discount: number;
  codFee: number;
  total: number;
  currency: string;
  channel: OrderChannel;
  conversationId?: Types.ObjectId | null;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  amountPaid: number;
  amountRefunded: number;
  status: OrderStatus;
  statusHistory: IStatusHistoryEntry[];
  shippingAddress: IAddress;
  /** Note written by the customer. */
  customerNote?: string;
  /** Internal seller notes. */
  notes: IOrderNote[];
  auditLog: IAuditEntry[];
  /** Stock was reserved (decremented) for this order; released on cancel/return. */
  stockReserved: boolean;
  shipmentId?: Types.ObjectId | null;
  courier?: Courier | null;
  trackingNumber?: string | null;
  /** Seller must confirm before this time, else auto-cancel (cron). */
  confirmBy?: Date | null;
  confirmedAt?: Date | null;
  pickedUpAt?: Date | null;
  shippedAt?: Date | null;
  deliveredAt?: Date | null;
  cancelledAt?: Date | null;
  cancelReason?: string | null;
  returnInitiatedAt?: Date | null;
  returnedAt?: Date | null;
  /** Courier lost / "delivered but not received" claim open. */
  disputed: boolean;
  /** Public tracking token for /track/[orderId] and /pay/[orderId] links. */
  publicToken: string;
  createdBy: IActor;
}

export type OrderDoc = HydratedDocument<IOrder>;

const orderItemSchema = new Schema<IOrderItem>({
  productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  name: { type: String, required: true, trim: true },
  sku: { type: String, default: null },
  imageFileId: { type: Schema.Types.ObjectId, default: null },
  variantSelection: {
    type: [new Schema<IVariantSelection>({ name: { type: String, required: true }, option: { type: String, required: true } }, { _id: false })],
    default: [],
  },
  unitPrice: { type: Number, required: true, min: 0, validate: integerAmount },
  quantity: { type: Number, required: true, min: 1, validate: { validator: Number.isInteger, message: "Quantity must be a whole number" } },
  lineTotal: { type: Number, required: true, min: 0, validate: integerAmount },
  cancelledQuantity: { type: Number, default: 0, min: 0 },
  returnedQuantity: { type: Number, default: 0, min: 0 },
  weightGrams: { type: Number, min: 0 },
});

const statusHistorySchema = new Schema<IStatusHistoryEntry>(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    at: { type: Date, default: Date.now },
    by: { type: actorSchema, required: true },
    note: { type: String, trim: true },
  },
  { _id: false }
);

const orderNoteSchema = new Schema<IOrderNote>({
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  at: { type: Date, default: Date.now },
  by: { type: actorSchema, required: true },
});

const money = { type: Number, default: 0, min: 0, validate: integerAmount };

const orderSchema = new Schema<IOrder>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderNumber: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
    customerSnapshot: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, default: null },
      email: { type: String, default: null },
    },
    items: {
      type: [orderItemSchema],
      validate: { validator: (v: unknown[]) => v.length > 0, message: "An order needs at least one item" },
    },
    subtotal: { ...money, required: true },
    shippingFee: money,
    discount: money,
    codFee: money,
    total: { ...money, required: true },
    currency: { type: String, default: CURRENCY },
    channel: { type: String, enum: ORDER_CHANNELS, required: true, default: "manual" },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", default: null },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true, default: "cod" },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "unpaid" },
    amountPaid: money,
    amountRefunded: money,
    status: { type: String, enum: ORDER_STATUSES, default: "pending" },
    statusHistory: { type: [statusHistorySchema], default: [] },
    shippingAddress: { type: addressSchema, required: true },
    customerNote: { type: String, trim: true, maxlength: 1000 },
    notes: { type: [orderNoteSchema], default: [] },
    auditLog: { type: [auditEntrySchema], default: [] },
    stockReserved: { type: Boolean, default: false },
    shipmentId: { type: Schema.Types.ObjectId, ref: "Shipment", default: null },
    courier: { type: String, enum: COURIERS, default: null },
    trackingNumber: { type: String, default: null },
    confirmBy: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    pickedUpAt: { type: Date, default: null },
    shippedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: null },
    returnInitiatedAt: { type: Date, default: null },
    returnedAt: { type: Date, default: null },
    disputed: { type: Boolean, default: false },
    publicToken: { type: String, required: true },
    createdBy: { type: actorSchema, required: true },
  },
  { timestamps: true, versionKey: false }
);

orderSchema.index({ sellerId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ sellerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, paymentStatus: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, paymentMethod: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, channel: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, customerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, "items.productId": 1 });
orderSchema.index({ status: 1, confirmBy: 1 }); // auto-cancel cron
orderSchema.index({ sellerId: 1, deliveredAt: -1 }, { partialFilterExpression: { deliveredAt: { $type: "date" } } }); // delivered sales (analytics)
orderSchema.index({ publicToken: 1 }, { unique: true });
orderSchema.index({ trackingNumber: 1 }, { partialFilterExpression: { trackingNumber: { $type: "string" } } });

const Order = defineModel<IOrder>("Order", orderSchema);
export { Order };
export default Order;
