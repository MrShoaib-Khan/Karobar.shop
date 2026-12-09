import { Schema, type HydratedDocument, type Types } from "mongoose";

import { auditEntrySchema, defineModel, dimensionsSchema, integerAmount, type IAuditEntry, type IDimensions, type Timestamps } from "./shared";

export const PRODUCT_STATUSES = ["active", "draft", "out_of_stock"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const MAX_PRODUCT_IMAGES = 5;
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

/** Last stock alert sent while stock stays low (prevents duplicate notifications). */
export const STOCK_ALERT_LEVELS = ["low", "out"] as const;
export type StockAlertLevel = (typeof STOCK_ALERT_LEVELS)[number];

export interface IProductVariant {
  /** e.g. "Size", "Color", "Weight" */
  name: string;
  /** e.g. ["S", "M", "L"] */
  options: string[];
  /** PKR added to the base price when any option of this variant is chosen (may be negative). */
  priceModifier: number;
}

export interface IProduct extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  name: string;
  /** Unique per seller. */
  slug: string;
  description?: string;
  /** Integer PKR. */
  price: number;
  /** Integer PKR, lower than price when on sale. */
  salePrice?: number | null;
  /** GridFS file ids (max 5). URL: `/api/files/<id>`. */
  images: Types.ObjectId[];
  categoryId?: Types.ObjectId | null;
  variants: IProductVariant[];
  stockQuantity: number;
  lowStockThreshold: number;
  status: ProductStatus;
  weightGrams: number;
  dimensions: IDimensions;
  /** Unique per seller when set. */
  sku?: string | null;
  tags: string[];
  /** Set when a product that appears in orders is deleted: hidden everywhere, kept for order history. */
  archivedAt?: Date | null;
  /** "low"/"out" once a stock alert was sent; reset to null when stock is back above the threshold. */
  stockAlert?: StockAlertLevel | null;
  /** Stock changes and other edits (not selected by default). */
  auditLog: IAuditEntry[];
}

export type ProductDoc = HydratedDocument<IProduct>;

const variantSchema = new Schema<IProductVariant>(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    options: {
      type: [{ type: String, trim: true, maxlength: 60 }],
      validate: { validator: (v: string[]) => v.length > 0 && v.length <= 50, message: "A variant needs 1–50 options" },
    },
    priceModifier: { type: Number, default: 0, validate: integerAmount },
  },
  { _id: false }
);

const productSchema = new Schema<IProduct>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 220 },
    description: { type: String, trim: true, maxlength: 5000 },
    price: { type: Number, required: true, min: 0, validate: integerAmount },
    salePrice: { type: Number, min: 0, default: null, validate: { validator: (v: number | null) => v == null || Number.isInteger(v), message: "salePrice must be a whole number of rupees" } },
    images: {
      type: [{ type: Schema.Types.ObjectId }],
      default: [],
      validate: { validator: (v: unknown[]) => v.length <= MAX_PRODUCT_IMAGES, message: `At most ${MAX_PRODUCT_IMAGES} images` },
    },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    variants: { type: [variantSchema], default: [] },
    stockQuantity: { type: Number, required: true, min: 0, default: 0, validate: { validator: Number.isInteger, message: "Stock must be a whole number" } },
    lowStockThreshold: { type: Number, min: 0, default: DEFAULT_LOW_STOCK_THRESHOLD },
    status: { type: String, enum: PRODUCT_STATUSES, default: "active" },
    weightGrams: { type: Number, min: 0, default: 500 },
    dimensions: { type: dimensionsSchema, default: () => ({}) },
    sku: { type: String, trim: true, maxlength: 64, default: null },
    tags: { type: [{ type: String, trim: true, lowercase: true }], default: [] },
    archivedAt: { type: Date, default: null },
    stockAlert: { type: String, enum: [...STOCK_ALERT_LEVELS, null], default: null },
    auditLog: { type: [auditEntrySchema], default: [], select: false },
  },
  { timestamps: true, versionKey: false }
);

productSchema.index({ sellerId: 1, slug: 1 }, { unique: true });
productSchema.index({ sellerId: 1, sku: 1 }, { unique: true, partialFilterExpression: { sku: { $type: "string" } } });
productSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
productSchema.index({ sellerId: 1, categoryId: 1 });
productSchema.index({ sellerId: 1, stockQuantity: 1 });
productSchema.index({ name: "text", sku: "text", description: "text", tags: "text" }, { weights: { name: 5, sku: 5, tags: 2, description: 1 } });

/**
 * Status after a stock change: active ↔ out_of_stock automatically at 0; drafts stay drafts.
 * Atomic `$inc` updates bypass hooks, so services should call this (or `syncStockStatus`) after them.
 */
export function statusForStock(current: ProductStatus, stockQuantity: number): ProductStatus {
  if (current === "draft") return "draft";
  return stockQuantity <= 0 ? "out_of_stock" : "active";
}

productSchema.pre("save", function () {
  if (this.isModified("stockQuantity") || this.isNew) {
    this.status = statusForStock(this.status, this.stockQuantity);
  }
});

/** Effective unit price for a variant selection: (salePrice ?? price) + modifiers of the chosen variants. */
export function unitPriceFor(
  product: Pick<IProduct, "price" | "salePrice" | "variants">,
  selection: { name: string; option: string }[] = []
): number {
  const base = product.salePrice ?? product.price;
  return selection.reduce((sum, sel) => {
    const variant = product.variants.find((v) => v.name === sel.name && v.options.includes(sel.option));
    return sum + (variant?.priceModifier ?? 0);
  }, base);
}

const Product = defineModel<IProduct>("Product", productSchema);

/** Re-applies the auto out_of_stock/active toggle after an atomic stock update. */
export async function syncStockStatus(productId: Types.ObjectId | string, options: { session?: import("mongoose").ClientSession } = {}) {
  await Product.updateOne(
    { _id: productId, status: "active", stockQuantity: { $lte: 0 } },
    { $set: { status: "out_of_stock" } },
    { session: options.session }
  );
  await Product.updateOne(
    { _id: productId, status: "out_of_stock", stockQuantity: { $gt: 0 } },
    { $set: { status: "active" } },
    { session: options.session }
  );
}

export { Product };
export default Product;
