/**
 * Zod schemas for products, categories, stock and CSV import — shared by the API and the UI.
 * No server-only imports here (used in client components).
 */
import { z } from "zod";

/** Mirrors `PRODUCT_STATUSES` in `@/models/Product` (kept separate so the client bundle has no mongoose). */
export const PRODUCT_STATUS_VALUES = ["active", "draft", "out_of_stock"] as const;
export const PRODUCT_MAX_IMAGES = 5;
export const PRODUCT_MAX_VARIANTS = 5;
export const PRODUCT_DEFAULT_LOW_STOCK = 5;
export const STOCK_MODES = ["set", "add", "remove"] as const;
export type StockMode = (typeof STOCK_MODES)[number];

export const PRODUCT_SORTS = ["newest", "oldest", "name_asc", "name_desc", "price_asc", "price_desc", "stock_asc", "stock_desc"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const IMPORT_MAX_ROWS = 1000;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_COLUMNS = [
  "name",
  "description",
  "price",
  "sale_price",
  "stock",
  "low_stock_threshold",
  "category",
  "sku",
  "weight_grams",
  "status",
] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

const rupees = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .int(`${label} must be a whole number of rupees`)
    .min(0, `${label} can't be negative`)
    .max(100_000_000, `${label} is too large`);

const wholeCount = (label: string, max = 1_000_000) =>
  z
    .number({ error: `${label} must be a number` })
    .int(`${label} must be a whole number`)
    .min(0, `${label} can't be negative`)
    .max(max, `${label} is too large`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((v) => (v ? v : undefined));

export const skuSchema = z
  .string()
  .trim()
  .max(64, "SKU is too long (max 64)")
  .regex(/^[A-Za-z0-9._\-/]*$/, "SKU can only use letters, numbers, - _ . /")
  .transform((v) => v.toUpperCase());

export const variantSchema = z
  .object({
    name: z.string().trim().min(1, "Variant name is required").max(40, "Variant name is too long"),
    options: z
      .array(z.string().trim().min(1, "Option can't be empty").max(60, "Option is too long"))
      .min(1, "Add at least one option")
      .max(50, "At most 50 options")
      .refine((opts) => new Set(opts.map((o) => o.toLowerCase())).size === opts.length, "Options must be different"),
    priceModifier: z
      .number({ error: "Extra price must be a number" })
      .int("Extra price must be whole rupees")
      .min(-10_000_000)
      .max(10_000_000)
      .default(0),
  })
  .strict();
export type VariantInput = z.infer<typeof variantSchema>;

export const dimensionsInputSchema = z
  .object({
    lengthCm: z.number().min(0, "Can't be negative").max(1000, "Too large").default(0),
    widthCm: z.number().min(0, "Can't be negative").max(1000, "Too large").default(0),
    heightCm: z.number().min(0, "Can't be negative").max(1000, "Too large").default(0),
  })
  .strict();

const productFields = {
  name: z.string().trim().min(2, "Product name is required").max(200, "Name is too long"),
  description: z.string().trim().max(5000, "Description is too long (max 5000)").optional(),
  price: rupees("Price"),
  salePrice: rupees("Sale price").nullable().optional(),
  categoryId: objectId.nullable().optional(),
  variants: z
    .array(variantSchema)
    .max(PRODUCT_MAX_VARIANTS, `At most ${PRODUCT_MAX_VARIANTS} variants`)
    .refine((vs) => new Set(vs.map((v) => v.name.toLowerCase())).size === vs.length, "Each variant needs a different name"),
  stockQuantity: wholeCount("Stock"),
  lowStockThreshold: wholeCount("Low stock alert", 100_000),
  sku: skuSchema.optional().nullable(),
  weightGrams: wholeCount("Weight", 500_000),
  dimensions: dimensionsInputSchema,
  status: z.enum(PRODUCT_STATUS_VALUES, { error: "Status must be active, draft or out of stock" }),
  tags: z.array(z.string().trim().min(1).max(40)).max(20),
};

function saleBelowPrice(data: { price?: number; salePrice?: number | null }, ctx: z.RefinementCtx) {
  if (data.salePrice != null && data.price != null && data.salePrice >= data.price) {
    ctx.addIssue({ code: "custom", path: ["salePrice"], message: "Sale price must be lower than the price" });
  }
}

export const productCreateSchema = z
  .object({
    ...productFields,
    variants: productFields.variants.default([]),
    stockQuantity: productFields.stockQuantity.default(0),
    lowStockThreshold: productFields.lowStockThreshold.default(PRODUCT_DEFAULT_LOW_STOCK),
    weightGrams: productFields.weightGrams.default(500),
    dimensions: dimensionsInputSchema.optional(),
    status: productFields.status.default("active"),
    tags: productFields.tags.default([]),
  })
  .strict()
  .superRefine(saleBelowPrice);
export type ProductCreateInput = z.input<typeof productCreateSchema>;
export type ProductCreateData = z.output<typeof productCreateSchema>;

/** Every field optional. Sale price is re-checked against the stored price in the service. */
export const productUpdateSchema = z
  .object({
    name: productFields.name.optional(),
    description: productFields.description.nullable(),
    price: productFields.price.optional(),
    salePrice: productFields.salePrice,
    categoryId: productFields.categoryId,
    variants: productFields.variants.optional(),
    stockQuantity: productFields.stockQuantity.optional(),
    lowStockThreshold: productFields.lowStockThreshold.optional(),
    sku: productFields.sku,
    weightGrams: productFields.weightGrams.optional(),
    dimensions: dimensionsInputSchema.optional(),
    status: productFields.status.optional(),
    tags: productFields.tags.optional(),
  })
  .strict()
  .superRefine(saleBelowPrice);
export type ProductUpdateInput = z.input<typeof productUpdateSchema>;
export type ProductUpdateData = z.output<typeof productUpdateSchema>;

const boolParam = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((v) => v === true || v === "1" || v === "true");

export const productListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(PRODUCT_STATUS_VALUES).optional().or(z.literal("").transform(() => undefined)),
  /** A category id, or "none" for uncategorised products. */
  categoryId: z.union([objectId, z.literal("none"), z.literal("").transform(() => undefined)]).optional(),
  lowStock: boolParam,
  sort: z.enum(PRODUCT_SORTS).optional().or(z.literal("").transform(() => undefined)),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
export type ProductListQuery = z.output<typeof productListQuerySchema>;

export const stockAdjustSchema = z
  .object({
    mode: z.enum(STOCK_MODES, { error: "Choose set, add or remove" }),
    quantity: wholeCount("Quantity"),
    reason: z.string().trim().max(200, "Reason is too long").optional().default(""),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.mode !== "set" && data.quantity < 1) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "Enter at least 1" });
    }
  });
export type StockAdjustInput = z.input<typeof stockAdjustSchema>;

export const imageReorderSchema = z
  .object({
    imageIds: z.array(objectId).max(PRODUCT_MAX_IMAGES),
  })
  .strict();

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export const categoryCreateSchema = z
  .object({
    name: z.string().trim().min(1, "Category name is required").max(80, "Name is too long (max 80)"),
    description: optionalText(500),
  })
  .strict();
export type CategoryCreateInput = z.input<typeof categoryCreateSchema>;

export const categoryUpdateSchema = z
  .object({
    name: categoryCreateSchema.shape.name.optional(),
    description: z.string().trim().max(500).nullable().optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .strict();

/** `DELETE /api/categories/[id]?moveTo=<categoryId|none>` */
export const categoryDeleteQuerySchema = z.object({
  moveTo: z.union([objectId, z.literal("none")]).optional(),
});

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------

export const IMPORT_MODES = ["dry_run", "commit"] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

/** "Rs 2,500" / "2500" / "" → number | undefined | NaN (NaN = not a number). */
export function parseCsvNumber(raw: string | undefined | null): number | undefined {
  const value = (raw ?? "").trim();
  if (!value) return undefined;
  const cleaned = value.replace(/^(rs\.?|pkr)\s*/i, "").replace(/[,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

/** "Active" / "out of stock" / "out-of-stock" → status value, "" → undefined, unknown → null. */
export function parseCsvStatus(raw: string | undefined | null): (typeof PRODUCT_STATUS_VALUES)[number] | undefined | null {
  const value = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!value) return undefined;
  if (value === "inactive" || value === "hidden") return "draft";
  return (PRODUCT_STATUS_VALUES as readonly string[]).includes(value) ? (value as (typeof PRODUCT_STATUS_VALUES)[number]) : null;
}
