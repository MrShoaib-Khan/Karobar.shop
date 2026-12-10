import { Schema, type HydratedDocument, type Types } from "mongoose";

import {
  RETURN_REASONS,
  RETURN_RESOLUTIONS,
  RETURN_SHIPPING_PAYERS,
  RETURN_STATUSES,
  RETURN_TYPES,
  type ReturnReason,
  type ReturnResolution,
  type ReturnShippingPayer,
  type ReturnStatus,
  type ReturnType,
} from "@/constants/returns";

import { actorSchema, auditEntrySchema, defineModel, type IActor, type IAuditEntry, type Timestamps } from "./shared";

export interface IReturnItem {
  /** `_id` of the order item. */
  orderItemId: Types.ObjectId;
  productId: Types.ObjectId;
  name: string;
  quantity: number;
  /** Approved quantity (partial approval). */
  approvedQuantity?: number | null;
  reason?: ReturnReason;
}

export interface IReturnRequest extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  orderId: Types.ObjectId;
  customerId: Types.ObjectId;
  type: ReturnType;
  reason: ReturnReason;
  description?: string;
  items: IReturnItem[];
  /** GridFS ids of photo proof. */
  photos: Types.ObjectId[];
  status: ReturnStatus;
  resolution: ReturnResolution;
  /** Integer PKR the customer requested / the seller approved. */
  requestedAmount: number;
  approvedAmount?: number | null;
  returnShippingPaidBy: ReturnShippingPayer;
  sellerNote?: string | null;
  rejectionReason?: string | null;
  returnShipmentId?: Types.ObjectId | null;
  /** Exchange / wrong-item reship. */
  reshipOrderId?: Types.ObjectId | null;
  refundId?: Types.ObjectId | null;
  escalation?: { at: Date; reason: string; resolvedAt?: Date | null; resolution?: string | null } | null;
  statusHistory: { status: ReturnStatus; at: Date; by: IActor; note?: string }[];
  auditLog: IAuditEntry[];
  requestedBy: IActor;
  // --- Phase 3C additions ---
  /** What the customer asked for (`resolution` holds what the seller approved). */
  requestedResolution?: ReturnResolution | null;
  /** True for "delivered but not received" reports and other disputes. */
  isDispute: boolean;
  /** The item has to come back before the refund / exchange completes. */
  requiresReturn: boolean;
  /** Where to send a refund for COD orders (account number encrypted with lib/crypto). */
  refundAccount?: { method: "jazzcash" | "easypaisa" | "bank_transfer"; accountTitle: string; accountNumber: string; bankName?: string | null } | null;
  /** Seller asked the customer for more information. */
  infoRequest?: { question: string; askedAt: Date; answer?: string | null; answeredAt?: Date | null; photos: Types.ObjectId[] } | null;
  /** Message shown to the customer after approval (return instructions). */
  instructions?: string | null;
  /** Item came back: restocked or written off. */
  receivedAt?: Date | null;
  restockAction?: "restock" | "write_off" | null;
  /** Exchange: new total − value of returned items (> 0 customer pays, < 0 seller refunds). */
  priceDifference?: number | null;
  /** OTP-verified submission from the public tracking page. */
  phoneVerifiedAt?: Date | null;
}

export type ReturnRequestDoc = HydratedDocument<IReturnRequest>;

const returnItemSchema = new Schema<IReturnItem>(
  {
    orderItemId: { type: Schema.Types.ObjectId, required: true },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    approvedQuantity: { type: Number, default: null, min: 0 },
    reason: { type: String, enum: RETURN_REASONS },
  },
  { _id: false }
);

const returnRequestSchema = new Schema<IReturnRequest>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
    type: { type: String, enum: RETURN_TYPES, default: "return" },
    reason: { type: String, enum: RETURN_REASONS, required: true },
    description: { type: String, trim: true, maxlength: 2000 },
    items: { type: [returnItemSchema], default: [] },
    photos: { type: [{ type: Schema.Types.ObjectId }], default: [] },
    status: { type: String, enum: RETURN_STATUSES, default: "requested" },
    resolution: { type: String, enum: RETURN_RESOLUTIONS, default: "refund" },
    requestedAmount: { type: Number, default: 0, min: 0 },
    approvedAmount: { type: Number, default: null, min: 0 },
    returnShippingPaidBy: { type: String, enum: RETURN_SHIPPING_PAYERS, default: "seller" },
    sellerNote: { type: String, default: null },
    rejectionReason: { type: String, default: null },
    returnShipmentId: { type: Schema.Types.ObjectId, ref: "Shipment", default: null },
    reshipOrderId: { type: Schema.Types.ObjectId, ref: "Order", default: null },
    refundId: { type: Schema.Types.ObjectId, ref: "Refund", default: null },
    escalation: {
      type: new Schema(
        { at: { type: Date, required: true }, reason: { type: String, required: true }, resolvedAt: { type: Date, default: null }, resolution: { type: String, default: null } },
        { _id: false }
      ),
      default: null,
    },
    statusHistory: {
      type: [new Schema({ status: { type: String, enum: RETURN_STATUSES, required: true }, at: { type: Date, default: Date.now }, by: { type: actorSchema, required: true }, note: String }, { _id: false })],
      default: [],
    },
    auditLog: { type: [auditEntrySchema], default: [] },
    requestedBy: { type: actorSchema, required: true },
    requestedResolution: { type: String, enum: RETURN_RESOLUTIONS, default: null },
    isDispute: { type: Boolean, default: false },
    requiresReturn: { type: Boolean, default: true },
    refundAccount: {
      type: new Schema(
        {
          method: { type: String, enum: ["jazzcash", "easypaisa", "bank_transfer"], required: true },
          accountTitle: { type: String, required: true, trim: true },
          accountNumber: { type: String, required: true },
          bankName: { type: String, default: null },
        },
        { _id: false }
      ),
      default: null,
    },
    infoRequest: {
      type: new Schema(
        {
          question: { type: String, required: true, trim: true, maxlength: 1000 },
          askedAt: { type: Date, required: true },
          answer: { type: String, default: null, maxlength: 2000 },
          answeredAt: { type: Date, default: null },
          photos: { type: [{ type: Schema.Types.ObjectId }], default: [] },
        },
        { _id: false }
      ),
      default: null,
    },
    instructions: { type: String, default: null, maxlength: 2000 },
    receivedAt: { type: Date, default: null },
    restockAction: { type: String, enum: ["restock", "write_off", null], default: null },
    priceDifference: { type: Number, default: null },
    phoneVerifiedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

returnRequestSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
returnRequestSchema.index({ sellerId: 1, orderId: 1 });
returnRequestSchema.index({ sellerId: 1, customerId: 1 });
returnRequestSchema.index({ sellerId: 1, isDispute: 1, createdAt: -1 });
returnRequestSchema.index({ sellerId: 1, createdAt: -1 }); // return rate per period (analytics)

const ReturnRequest = defineModel<IReturnRequest>("ReturnRequest", returnRequestSchema);
export { ReturnRequest };
export default ReturnRequest;
