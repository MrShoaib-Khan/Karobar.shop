import type { Types } from "mongoose";

import { fileUrl } from "@/lib/storage";
import Category from "@/models/Category";
import type { IProduct } from "@/models/Product";
import type { Product, ProductStatus } from "@/types/product";

type ProductLike = Pick<
  IProduct,
  | "_id"
  | "name"
  | "slug"
  | "description"
  | "sku"
  | "price"
  | "salePrice"
  | "images"
  | "categoryId"
  | "variants"
  | "stockQuantity"
  | "lowStockThreshold"
  | "status"
  | "weightGrams"
  | "dimensions"
  | "tags"
  | "createdAt"
  | "updatedAt"
>;

export function isLowStock(p: Pick<IProduct, "stockQuantity" | "lowStockThreshold">): boolean {
  return p.stockQuantity > 0 && p.stockQuantity <= p.lowStockThreshold;
}

/** API shape: `id` not `_id`, ISO dates, integer PKR. */
export function toProductDTO(p: ProductLike, categoryNames: Map<string, string> = new Map()): Product {
  const categoryId = p.categoryId ? p.categoryId.toString() : null;
  const salePrice = p.salePrice ?? null;
  return {
    id: p._id.toString(),
    name: p.name,
    slug: p.slug,
    description: p.description ?? "",
    sku: p.sku ?? null,
    price: p.price,
    salePrice,
    effectivePrice: salePrice ?? p.price,
    currency: "PKR",
    images: (p.images ?? []).map((id) => ({ id: id.toString(), url: fileUrl(id) })),
    categoryId,
    categoryName: categoryId ? (categoryNames.get(categoryId) ?? null) : null,
    variants: (p.variants ?? []).map((v) => ({ name: v.name, options: [...v.options], priceModifier: v.priceModifier ?? 0 })),
    stockQuantity: p.stockQuantity,
    lowStockThreshold: p.lowStockThreshold,
    isLowStock: isLowStock(p),
    status: p.status as ProductStatus,
    weightGrams: p.weightGrams ?? 0,
    dimensions: {
      lengthCm: p.dimensions?.lengthCm ?? 0,
      widthCm: p.dimensions?.widthCm ?? 0,
      heightCm: p.dimensions?.heightCm ?? 0,
    },
    tags: [...(p.tags ?? [])],
    createdAt: new Date(p.createdAt).toISOString(),
    updatedAt: new Date(p.updatedAt).toISOString(),
  };
}

/** Category id → name for the given products (one query). */
export async function categoryNamesFor(
  sellerId: Types.ObjectId,
  products: { categoryId?: Types.ObjectId | null }[]
): Promise<Map<string, string>> {
  const ids = [...new Set(products.map((p) => p.categoryId?.toString()).filter((id): id is string => Boolean(id)))];
  if (!ids.length) return new Map();
  const cats = await Category.find({ sellerId, _id: { $in: ids } }).select("name").lean();
  return new Map(cats.map((c) => [c._id.toString(), c.name]));
}

export async function serializeProducts(sellerId: Types.ObjectId, products: ProductLike[]): Promise<Product[]> {
  const names = await categoryNamesFor(sellerId, products);
  return products.map((p) => toProductDTO(p, names));
}

export async function serializeProduct(sellerId: Types.ObjectId, product: ProductLike): Promise<Product> {
  const [dto] = await serializeProducts(sellerId, [product]);
  return dto;
}
