import { Types } from "mongoose";

import { HttpError, badRequest, escapeRegex, notFound, paginated, type Paginated } from "@/lib/api";
import { auditEntry, diffChanges } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import { deleteFile, readImageUpload, saveFile } from "@/lib/storage";
import Category from "@/models/Category";
import { nextSequence } from "@/models/Counter";
import Order from "@/models/Order";
import Product, { MAX_PRODUCT_IMAGES, statusForStock, type IProduct, type ProductDoc } from "@/models/Product";
import type { Product as ProductDTO, ProductDeleteResult, ProductStats } from "@/types/product";
import {
  PRODUCT_DEFAULT_LOW_STOCK,
  imageReorderSchema,
  productCreateSchema,
  productUpdateSchema,
  type ProductCreateInput,
  type ProductListQuery,
  type ProductSort,
  type ProductUpdateInput,
} from "@/validators/products";

import { serializeProduct, serializeProducts } from "./serialize";
import { checkStockAlert, stockAlertLevel } from "./stock";
import { fieldConflict, fieldInvalid, randomToken, skuPrefix, slugify, type SellerCtx } from "./utils";

const SORTS: Record<ProductSort, Record<string, 1 | -1>> = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  name_asc: { name: 1, _id: 1 },
  name_desc: { name: -1, _id: -1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: -1 },
  stock_asc: { stockQuantity: 1, _id: 1 },
  stock_desc: { stockQuantity: -1, _id: -1 },
};

/** Products the seller can see (archived ones are hidden everywhere). */
const visible = (sellerId: Types.ObjectId) => ({ sellerId, archivedAt: null });

const LOW_STOCK_EXPR = { $and: [{ $gt: ["$stockQuantity", 0] }, { $lte: ["$stockQuantity", "$lowStockThreshold"] }] };

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

export async function listProducts(sellerId: Types.ObjectId, query: ProductListQuery): Promise<Paginated<ProductDTO>> {
  await connectDB();
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const filter: Record<string, unknown> = visible(sellerId);
  if (query.status) filter.status = query.status;
  if (query.categoryId === "none") filter.categoryId = null;
  else if (query.categoryId) filter.categoryId = new Types.ObjectId(query.categoryId);
  if (query.lowStock) filter.$expr = LOW_STOCK_EXPR;
  if (query.search) {
    const rx = { $regex: escapeRegex(query.search), $options: "i" };
    filter.$or = [{ name: rx }, { sku: rx }, { tags: rx }];
  }

  const [docs, total] = await Promise.all([
    Product.find(filter)
      .sort(SORTS[query.sort ?? "newest"])
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);
  return paginated(await serializeProducts(sellerId, docs), total, { page, limit });
}

export async function productStats(sellerId: Types.ObjectId): Promise<ProductStats> {
  await connectDB();
  const [row] = await Product.aggregate<ProductStats>([
    { $match: visible(sellerId) },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        active: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
        draft: { $sum: { $cond: [{ $eq: ["$status", "draft"] }, 1, 0] } },
        outOfStock: { $sum: { $cond: [{ $eq: ["$status", "out_of_stock"] }, 1, 0] } },
        lowStock: { $sum: { $cond: [LOW_STOCK_EXPR, 1, 0] } },
      },
    },
    { $project: { _id: 0 } },
  ]);
  return row ?? { total: 0, active: 0, draft: 0, outOfStock: 0, lowStock: 0 };
}

async function loadProduct(sellerId: Types.ObjectId, id: Types.ObjectId): Promise<ProductDoc> {
  const doc = await Product.findOne({ _id: id, ...visible(sellerId) });
  if (!doc) throw notFound("Product not found");
  return doc;
}

export async function getProduct(sellerId: Types.ObjectId, id: Types.ObjectId): Promise<ProductDTO> {
  await connectDB();
  const doc = await Product.findOne({ _id: id, ...visible(sellerId) }).lean();
  if (!doc) throw notFound("Product not found");
  return serializeProduct(sellerId, doc);
}

// ---------------------------------------------------------------------------
// Slug / SKU / category helpers
// ---------------------------------------------------------------------------

async function uniqueSlug(sellerId: Types.ObjectId, name: string): Promise<string> {
  const base = slugify(name) || `product-${randomToken(5)}`;
  const taken = await Product.find({ sellerId, slug: { $regex: `^${escapeRegex(base)}(-\\d+)?$` } })
    .select("slug")
    .lean();
  const used = new Set(taken.map((p) => p.slug));
  if (!used.has(base)) return base;
  for (let i = 2; i < 10_000; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${randomToken(5)}`;
}

/** "LAW-0001": name prefix + per-seller sequence, skipping SKUs the seller already typed in. */
async function generateSku(sellerId: Types.ObjectId, name: string): Promise<string> {
  const prefix = skuPrefix(name);
  for (let attempt = 0; attempt < 20; attempt++) {
    const seq = await nextSequence(sellerId, "product_sku");
    const sku = `${prefix}-${String(seq).padStart(4, "0")}`;
    if (!(await Product.exists({ sellerId, sku }))) return sku;
  }
  return `${prefix}-${randomToken(6).toUpperCase()}`;
}

async function assertSkuFree(sellerId: Types.ObjectId, sku: string, exceptId?: Types.ObjectId) {
  const clash = await Product.exists({ sellerId, sku, ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
  if (clash) throw fieldConflict("sku", "Another product already uses this SKU", "SKU_EXISTS");
}

async function assertCategory(sellerId: Types.ObjectId, categoryId: string | null | undefined): Promise<Types.ObjectId | null> {
  if (!categoryId) return null;
  const exists = await Category.exists({ _id: categoryId, sellerId });
  if (!exists) throw fieldInvalid("categoryId", "Category not found");
  return new Types.ObjectId(categoryId);
}

function isDuplicateKey(error: unknown, field: string): boolean {
  if (typeof error !== "object" || error === null || (error as { code?: number }).code !== 11000) return false;
  const e = error as { keyPattern?: Record<string, unknown>; keyValue?: Record<string, unknown> };
  return field in (e.keyPattern ?? e.keyValue ?? {});
}

// ---------------------------------------------------------------------------
// Create / update
// ---------------------------------------------------------------------------

export interface WriteOptions {
  /** Category already resolved by the caller (import). */
  categoryObjectId?: Types.ObjectId | null;
}

export async function createProduct(ctx: SellerCtx, input: ProductCreateInput, options: WriteOptions = {}): Promise<ProductDTO> {
  await connectDB();
  const data = productCreateSchema.parse(input);
  const categoryId = options.categoryObjectId !== undefined ? options.categoryObjectId : await assertCategory(ctx.sellerId, data.categoryId);

  let sku = data.sku || null;
  if (sku) await assertSkuFree(ctx.sellerId, sku);
  else sku = await generateSku(ctx.sellerId, data.name);

  const fields = {
    sellerId: ctx.sellerId,
    name: data.name,
    description: data.description || undefined,
    price: data.price,
    salePrice: data.salePrice ?? null,
    categoryId,
    variants: data.variants,
    stockQuantity: data.stockQuantity,
    lowStockThreshold: data.lowStockThreshold ?? PRODUCT_DEFAULT_LOW_STOCK,
    status: statusForStock(data.status, data.stockQuantity),
    weightGrams: data.weightGrams,
    dimensions: data.dimensions ?? { lengthCm: 0, widthCm: 0, heightCm: 0 },
    sku,
    tags: data.tags,
    images: [],
    // A product created already low doesn't alert; it alerts if it gets worse later.
    stockAlert: stockAlertLevel(data.stockQuantity, data.lowStockThreshold ?? PRODUCT_DEFAULT_LOW_STOCK),
    auditLog: [auditEntry(ctx.actor, "product.created", { stockQuantity: { to: data.stockQuantity } })],
  };

  let doc: ProductDoc | null = null;
  for (let attempt = 0; attempt < 3 && !doc; attempt++) {
    try {
      doc = await Product.create({ ...fields, slug: await uniqueSlug(ctx.sellerId, data.name) });
    } catch (error) {
      // Two products with the same name created at once: try the next free slug.
      if (isDuplicateKey(error, "slug") && attempt < 2) continue;
      if (isDuplicateKey(error, "sku")) throw fieldConflict("sku", "Another product already uses this SKU", "SKU_EXISTS");
      throw error;
    }
  }
  if (!doc) throw new HttpError(500, "Could not save the product. Please try again.");
  return serializeProduct(ctx.sellerId, doc.toObject());
}

const AUDITED_FIELDS: (keyof IProduct & string)[] = [
  "name",
  "price",
  "salePrice",
  "categoryId",
  "stockQuantity",
  "lowStockThreshold",
  "status",
  "sku",
  "weightGrams",
];

export async function updateProduct(
  ctx: SellerCtx,
  id: Types.ObjectId,
  input: ProductUpdateInput,
  options: WriteOptions = {}
): Promise<ProductDTO> {
  await connectDB();
  const data = productUpdateSchema.parse(input);
  const doc = await loadProduct(ctx.sellerId, id);
  const before = doc.toObject();

  const price = data.price ?? doc.price;
  const salePrice = data.salePrice !== undefined ? data.salePrice : (doc.salePrice ?? null);
  if (salePrice != null && salePrice >= price) {
    throw fieldInvalid("salePrice", "Sale price must be lower than the price");
  }

  if (data.name !== undefined) doc.name = data.name;
  if (data.description !== undefined) doc.description = data.description || undefined;
  doc.price = price;
  doc.salePrice = salePrice;
  if (options.categoryObjectId !== undefined) doc.categoryId = options.categoryObjectId;
  else if (data.categoryId !== undefined) doc.categoryId = await assertCategory(ctx.sellerId, data.categoryId);
  if (data.variants !== undefined) doc.set("variants", data.variants);
  if (data.lowStockThreshold !== undefined) doc.lowStockThreshold = data.lowStockThreshold;
  if (data.weightGrams !== undefined) doc.weightGrams = data.weightGrams;
  if (data.dimensions !== undefined) doc.set("dimensions", data.dimensions);
  if (data.tags !== undefined) doc.tags = data.tags;
  if (data.sku !== undefined) {
    const sku = data.sku || null;
    if (!sku) doc.sku = await generateSku(ctx.sellerId, doc.name);
    else if (sku !== doc.sku) {
      await assertSkuFree(ctx.sellerId, sku, doc._id);
      doc.sku = sku;
    }
  }

  const stockChanged = data.stockQuantity !== undefined && data.stockQuantity !== doc.stockQuantity;
  if (data.stockQuantity !== undefined) doc.stockQuantity = data.stockQuantity;
  doc.status = statusForStock(data.status ?? doc.status, doc.stockQuantity);

  const changes = diffChanges<IProduct>(before, doc.toObject(), AUDITED_FIELDS);
  try {
    await doc.save();
  } catch (error) {
    if (isDuplicateKey(error, "sku")) throw fieldConflict("sku", "Another product already uses this SKU", "SKU_EXISTS");
    throw error;
  }
  if (Object.keys(changes).length) {
    await Product.updateOne({ _id: doc._id }, { $push: { auditLog: auditEntry(ctx.actor, "product.updated", changes) } });
  }
  const thresholdChanged = data.lowStockThreshold !== undefined && data.lowStockThreshold !== before.lowStockThreshold;
  if (stockChanged || thresholdChanged) await checkStockAlert(doc._id);

  const fresh = await Product.findById(doc._id).lean();
  return serializeProduct(ctx.sellerId, fresh ?? doc.toObject());
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

/**
 * Products that appear in any order are archived (hidden, SKU/slug freed, images kept for the
 * order history); others are deleted together with their images.
 */
export async function deleteProduct(ctx: SellerCtx, id: Types.ObjectId): Promise<ProductDeleteResult> {
  await connectDB();
  const doc = await Product.findOne({ _id: id, ...visible(ctx.sellerId) }).lean();
  if (!doc) throw notFound("Product not found");

  const inOrders = await Order.exists({ sellerId: ctx.sellerId, "items.productId": doc._id });
  if (inOrders) {
    await Product.updateOne(
      { _id: doc._id, sellerId: ctx.sellerId },
      {
        $set: { archivedAt: new Date(), status: "draft", sku: null, slug: `${doc.slug}-archived-${doc._id.toString()}`.slice(0, 220) },
        $push: { auditLog: auditEntry(ctx.actor, "product.archived", { sku: { from: doc.sku ?? null, to: null } }) },
      }
    );
    return { id: doc._id.toString(), archived: true };
  }

  await Product.deleteOne({ _id: doc._id, sellerId: ctx.sellerId });
  await Promise.all((doc.images ?? []).map((fileId) => deleteFile(fileId)));
  return { id: doc._id.toString(), archived: false };
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

/** Validates and stores uploaded images (`file` / `files` form fields), up to 5 per product. */
export async function addProductImages(ctx: SellerCtx, id: Types.ObjectId, files: FormDataEntryValue[]): Promise<ProductDTO> {
  await connectDB();
  const doc = await loadProduct(ctx.sellerId, id);
  if (!files.length) throw badRequest("Please choose an image to upload", undefined, "FILE_REQUIRED");
  const free = MAX_PRODUCT_IMAGES - doc.images.length;
  if (files.length > free) {
    throw badRequest(
      free <= 0 ? `A product can have at most ${MAX_PRODUCT_IMAGES} photos. Remove one first.` : `You can add ${free} more photo${free === 1 ? "" : "s"} (max ${MAX_PRODUCT_IMAGES}).`,
      undefined,
      "MAX_IMAGES"
    );
  }

  // Validate everything before storing anything.
  const uploads = [];
  for (const file of files) uploads.push(await readImageUpload(file));

  const saved: Types.ObjectId[] = [];
  for (const u of uploads) {
    const info = await saveFile(u.buffer, { filename: u.filename, contentType: u.contentType, sellerId: ctx.sellerId, visibility: "public" });
    saved.push(new Types.ObjectId(info.id));
  }

  // Atomic: only push while there is still room (two uploads at once can't exceed the limit).
  const result = await Product.updateOne(
    { _id: doc._id, sellerId: ctx.sellerId, archivedAt: null, [`images.${MAX_PRODUCT_IMAGES - saved.length}`]: { $exists: false } },
    { $push: { images: { $each: saved } } }
  );
  if (result.modifiedCount === 0) {
    await Promise.all(saved.map((f) => deleteFile(f)));
    throw badRequest(`A product can have at most ${MAX_PRODUCT_IMAGES} photos. Remove one first.`, undefined, "MAX_IMAGES");
  }
  return getProduct(ctx.sellerId, doc._id);
}

export async function removeProductImage(ctx: SellerCtx, id: Types.ObjectId, imageId: Types.ObjectId): Promise<ProductDTO> {
  await connectDB();
  const result = await Product.updateOne({ _id: id, ...visible(ctx.sellerId), images: imageId }, { $pull: { images: imageId } });
  if (result.matchedCount === 0) {
    await loadProduct(ctx.sellerId, id); // 404 for a missing product
    throw notFound("Photo not found");
  }
  // Keep the file when an order still shows it.
  const usedByOrder = await Order.exists({ sellerId: ctx.sellerId, "items.imageFileId": imageId });
  if (!usedByOrder) await deleteFile(imageId);
  return getProduct(ctx.sellerId, id);
}

/** New order of the product's images; must contain exactly the current image ids. */
export async function reorderProductImages(ctx: SellerCtx, id: Types.ObjectId, input: unknown): Promise<ProductDTO> {
  await connectDB();
  const { imageIds } = imageReorderSchema.parse(input);
  const doc = await loadProduct(ctx.sellerId, id);
  const current = doc.images.map((i) => i.toString()).sort();
  const next = [...imageIds].sort();
  if (current.length !== next.length || current.some((v, i) => v !== next[i])) {
    throw badRequest("The photo list has changed. Please refresh and try again.", { imageIds: ["Must list every current photo once"] }, "IMAGES_CHANGED");
  }
  doc.set(
    "images",
    imageIds.map((i) => new Types.ObjectId(i))
  );
  await doc.save();
  return getProduct(ctx.sellerId, doc._id);
}
