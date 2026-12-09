import type { Types } from "mongoose";

import { HttpError, badRequest, escapeRegex, notFound, paginated, type Paginated } from "@/lib/api";
import { connectDB } from "@/lib/db";
import Category, { type ICategory } from "@/models/Category";
import Product from "@/models/Product";
import type { Category as CategoryDTO } from "@/types/product";
import { categoryCreateSchema, categoryUpdateSchema, type CategoryCreateInput } from "@/validators/products";

import { fieldConflict, randomToken, slugify } from "./utils";

type CategoryLike = Pick<ICategory, "_id" | "name" | "slug" | "description" | "createdAt" | "updatedAt">;

export function toCategoryDTO(c: CategoryLike, productCount = 0): CategoryDTO {
  return {
    id: c._id.toString(),
    name: c.name,
    slug: c.slug,
    description: c.description ?? "",
    productCount,
    createdAt: new Date(c.createdAt).toISOString(),
    updatedAt: new Date(c.updatedAt).toISOString(),
  };
}

/** Product counts per category id (archived products excluded). */
async function productCounts(sellerId: Types.ObjectId, categoryIds: Types.ObjectId[]): Promise<Map<string, number>> {
  if (!categoryIds.length) return new Map();
  const rows = await Product.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { sellerId, archivedAt: null, categoryId: { $in: categoryIds } } },
    { $group: { _id: "$categoryId", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [r._id.toString(), r.count]));
}

const nameQuery = (name: string) => ({ $regex: `^${escapeRegex(name.trim())}$`, $options: "i" });

async function assertNameFree(sellerId: Types.ObjectId, name: string, exceptId?: Types.ObjectId) {
  const clash = await Category.findOne({ sellerId, name: nameQuery(name), ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    .select("_id")
    .lean();
  if (clash) throw fieldConflict("name", "You already have a category with this name", "CATEGORY_EXISTS");
}

async function uniqueCategorySlug(sellerId: Types.ObjectId, name: string, exceptId?: Types.ObjectId): Promise<string> {
  const base = slugify(name) || `category-${randomToken(4)}`;
  const taken = await Category.find({ sellerId, slug: { $regex: `^${escapeRegex(base)}(-\\d+)?$` }, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    .select("slug")
    .lean();
  const used = new Set(taken.map((c) => c.slug));
  if (!used.has(base)) return base;
  for (let i = 2; i < 1000; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${randomToken(4)}`;
}

export async function listCategories(
  sellerId: Types.ObjectId,
  query: { page: number; limit: number; skip: number; search?: string }
): Promise<Paginated<CategoryDTO>> {
  await connectDB();
  const filter: Record<string, unknown> = { sellerId };
  if (query.search) filter.name = { $regex: escapeRegex(query.search), $options: "i" };
  const [docs, total] = await Promise.all([
    Category.find(filter).sort({ sortOrder: 1, name: 1 }).skip(query.skip).limit(query.limit).lean(),
    Category.countDocuments(filter),
  ]);
  const counts = await productCounts(sellerId, docs.map((d) => d._id));
  return paginated(
    docs.map((d) => toCategoryDTO(d, counts.get(d._id.toString()) ?? 0)),
    total,
    query
  );
}

async function loadCategory(sellerId: Types.ObjectId, id: Types.ObjectId) {
  const doc = await Category.findOne({ _id: id, sellerId });
  if (!doc) throw notFound("Category not found");
  return doc;
}

export async function getCategory(sellerId: Types.ObjectId, id: Types.ObjectId): Promise<CategoryDTO> {
  await connectDB();
  const doc = await loadCategory(sellerId, id);
  const counts = await productCounts(sellerId, [doc._id]);
  return toCategoryDTO(doc, counts.get(doc._id.toString()) ?? 0);
}

export async function createCategory(sellerId: Types.ObjectId, input: CategoryCreateInput): Promise<CategoryDTO> {
  await connectDB();
  const data = categoryCreateSchema.parse(input);
  await assertNameFree(sellerId, data.name);
  const doc = await Category.create({
    sellerId,
    name: data.name,
    description: data.description,
    slug: await uniqueCategorySlug(sellerId, data.name),
  });
  return toCategoryDTO(doc, 0);
}

export async function updateCategory(sellerId: Types.ObjectId, id: Types.ObjectId, input: unknown): Promise<CategoryDTO> {
  await connectDB();
  const data = categoryUpdateSchema.parse(input);
  const doc = await loadCategory(sellerId, id);
  if (data.name !== undefined && data.name !== doc.name) {
    await assertNameFree(sellerId, data.name, doc._id);
    doc.name = data.name;
    doc.slug = await uniqueCategorySlug(sellerId, data.name, doc._id);
  }
  if (data.description !== undefined) doc.description = data.description ?? undefined;
  if (data.sortOrder !== undefined) doc.sortOrder = data.sortOrder;
  await doc.save();
  const counts = await productCounts(sellerId, [doc._id]);
  return toCategoryDTO(doc, counts.get(doc._id.toString()) ?? 0);
}

/**
 * Deletes a category. When it still has products the caller must choose:
 * `moveTo: <categoryId>` moves them, `moveTo: "none"` leaves them uncategorised.
 * Without a choice → 409 `CATEGORY_HAS_PRODUCTS`.
 */
export async function deleteCategory(
  sellerId: Types.ObjectId,
  id: Types.ObjectId,
  moveTo?: Types.ObjectId | "none"
): Promise<{ id: string; movedProducts: number; movedTo: string | null }> {
  await connectDB();
  const doc = await loadCategory(sellerId, id);
  const productCount = await Product.countDocuments({ sellerId, categoryId: doc._id, archivedAt: null });

  if (productCount > 0 && moveTo === undefined) {
    throw new HttpError(
      409,
      `This category has ${productCount} product${productCount === 1 ? "" : "s"}. Move them to another category or leave them uncategorised.`,
      { code: "CATEGORY_HAS_PRODUCTS" }
    );
  }

  let target: Types.ObjectId | null = null;
  if (moveTo && moveTo !== "none") {
    if (moveTo.equals(doc._id)) throw badRequest("Choose a different category to move the products to", { moveTo: ["Choose a different category"] });
    const exists = await Category.exists({ _id: moveTo, sellerId });
    if (!exists) throw badRequest("The category to move products to was not found", { moveTo: ["Category not found"] });
    target = moveTo;
  }

  // Archived products follow too, so no product points at a deleted category.
  await Product.updateMany({ sellerId, categoryId: doc._id }, { $set: { categoryId: target } });
  await Category.deleteOne({ _id: doc._id, sellerId });
  return { id: doc._id.toString(), movedProducts: productCount, movedTo: target ? target.toString() : null };
}

/**
 * Case-insensitive lookup by name; creates the category when missing (CSV import).
 * `cache` maps lower-cased names to ids across calls.
 */
export async function findOrCreateCategoryByName(
  sellerId: Types.ObjectId,
  name: string,
  cache: Map<string, Types.ObjectId>
): Promise<{ id: Types.ObjectId; created: boolean }> {
  const key = name.trim().toLowerCase();
  const cached = cache.get(key);
  if (cached) return { id: cached, created: false };
  const existing = await Category.findOne({ sellerId, name: nameQuery(name) }).select("_id").lean();
  if (existing) {
    cache.set(key, existing._id);
    return { id: existing._id, created: false };
  }
  const doc = await Category.create({ sellerId, name: name.trim(), slug: await uniqueCategorySlug(sellerId, name) });
  cache.set(key, doc._id);
  return { id: doc._id, created: true };
}
