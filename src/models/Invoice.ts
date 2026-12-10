import { Schema, type HydratedDocument, type Types } from "mongoose";

import { INVOICE_STATUSES, type InvoiceStatus } from "@/constants/ledger";

import type { IPlanTerms } from "./PricingPlan";
import { defineModel, integerAmount, type Timestamps } from "./shared";

export const INVOICE_LINE_TYPES = ["monthly_fee", "commission", "ai_fee", "shipping_markup", "charge", "adjustment", "discount"] as const;
export type InvoiceLineType = (typeof INVOICE_LINE_TYPES)[number];

export interface IInvoiceLine {
  type: InvoiceLineType;
  description: string;
  quantity: number;
  /** Integer PKR (negative for discounts). */
  unitAmount: number;
  amount: number;
  /** Manual charge included in this line. */
  chargeId?: Types.ObjectId | null;
}

export interface IInvoicePayment {
  amount: number;
  at: Date;
  method: string;
  reference?: string | null;
  recordedBy?: Types.ObjectId | null;
}

/** Monthly platform invoice to a seller (billing engine, Phase 4B). */
export interface IInvoice extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  /** Global, e.g. INV-2026-0001 (Counter with sellerId null). */
  invoiceNumber: string;
  /** "2026-11" — one invoice per seller per period. */
  periodKey: string;
  periodStart: Date;
  periodEnd: Date;
  lines: IInvoiceLine[];
  subtotal: number;
  total: number;
  amountPaid: number;
  status: InvoiceStatus;
  issuedAt?: Date | null;
  dueAt?: Date | null;
  paidAt?: Date | null;
  payments: IInvoicePayment[];
  planSnapshot?: IPlanTerms | null;
  notes?: string;
  createdBy?: Types.ObjectId | null;
  // --- Phase 4B ---
  /** Admin-only numbers behind the invoice (never sent to the seller — the shipping margin is hidden). */
  usage?: IInvoiceUsage | null;
  voidedAt?: Date | null;
  voidReason?: string | null;
}

/** What the billing engine counted for the period (admin-only). */
export interface IInvoiceUsage {
  deliveredOrders: number;
  /** Delivered order value after refunds, integer PKR. */
  deliveredValue: number;
  freeOrders: number;
  commissionBase: number;
  aiOrders: number;
  shipments: number;
  /** Platform shipping markup earned on parcels booked in the period (already collected in the shipping price; not billed). */
  shippingMargin: number;
}

export type InvoiceDoc = HydratedDocument<IInvoice>;

const invoiceSchema = new Schema<IInvoice>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    invoiceNumber: { type: String, required: true, trim: true },
    periodKey: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    lines: {
      type: [
        new Schema<IInvoiceLine>(
          {
            type: { type: String, enum: INVOICE_LINE_TYPES, required: true },
            description: { type: String, required: true, trim: true },
            quantity: { type: Number, default: 1 },
            unitAmount: { type: Number, required: true, validate: integerAmount },
            amount: { type: Number, required: true, validate: integerAmount },
            chargeId: { type: Schema.Types.ObjectId, ref: "Charge", default: null },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    subtotal: { type: Number, default: 0, validate: integerAmount },
    total: { type: Number, default: 0, validate: integerAmount },
    amountPaid: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: INVOICE_STATUSES, default: "draft" },
    issuedAt: { type: Date, default: null },
    dueAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    payments: {
      type: [
        new Schema<IInvoicePayment>(
          { amount: { type: Number, required: true, min: 1 }, at: { type: Date, default: Date.now }, method: { type: String, required: true }, reference: { type: String, default: null }, recordedBy: { type: Schema.Types.ObjectId, ref: "User", default: null } },
          { _id: false }
        ),
      ],
      default: [],
    },
    planSnapshot: { type: Schema.Types.Mixed, default: null },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    usage: { type: Schema.Types.Mixed, default: null },
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, trim: true, maxlength: 500, default: null },
  },
  { timestamps: true, versionKey: false }
);

invoiceSchema.index({ invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ sellerId: 1, periodKey: 1 }, { unique: true, partialFilterExpression: { status: { $in: INVOICE_STATUSES.filter((s) => s !== "void") } } });
invoiceSchema.index({ status: 1, dueAt: 1 });
invoiceSchema.index({ periodKey: 1, status: 1 });

const Invoice = defineModel<IInvoice>("Invoice", invoiceSchema);
export { Invoice };
export default Invoice;
