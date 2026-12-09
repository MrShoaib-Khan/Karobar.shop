/** API payload types for products and categories (what `/api/products` and `/api/categories` return). */

export type ProductStatus = "active" | "draft" | "out_of_stock";

export interface ProductImage {
  id: string;
  url: string;
}

export interface ProductVariant {
  /** e.g. "Size" */
  name: string;
  /** e.g. ["S", "M", "L"] */
  options: string[];
  /** Integer PKR added to the price when an option of this variant is chosen (may be negative). */
  priceModifier: number;
}

export interface ProductDimensions {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  sku: string | null;
  /** Integer PKR. */
  price: number;
  salePrice: number | null;
  /** salePrice ?? price */
  effectivePrice: number;
  currency: "PKR";
  images: ProductImage[];
  categoryId: string | null;
  categoryName: string | null;
  variants: ProductVariant[];
  stockQuantity: number;
  lowStockThreshold: number;
  /** 0 < stock ≤ threshold */
  isLowStock: boolean;
  status: ProductStatus;
  weightGrams: number;
  dimensions: ProductDimensions;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ProductList {
  items: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ProductStats {
  total: number;
  active: number;
  draft: number;
  outOfStock: number;
  lowStock: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryList {
  items: Category[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ProductDeleteResult {
  id: string;
  /** true = kept as archived because it appears in orders; false = deleted for good. */
  archived: boolean;
}

export interface ImportRowError {
  /** Line number in the CSV file (the header is row 1). */
  row: number;
  field?: string;
  message: string;
}

export interface ImportRowPreview {
  row: number;
  action: "create" | "update";
  name: string;
  sku: string | null;
  price: number;
  stockQuantity: number | null;
  category: string | null;
}

export interface ImportResult {
  mode: "dry_run" | "commit";
  totalRows: number;
  validRows: number;
  errorRows: number;
  /** Rows that would be (dry run) or were (commit) created / updated. */
  created: number;
  updated: number;
  newCategories: string[];
  errors: ImportRowError[];
  rows: ImportRowPreview[];
}
