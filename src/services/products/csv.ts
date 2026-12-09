import Papa from "papaparse";
import type { Types } from "mongoose";

import { badRequest, isHttpError } from "@/lib/api";
import { connectDB } from "@/lib/db";
import Category from "@/models/Category";
import Product from "@/models/Product";
import type { ImportResult, ImportRowError, ImportRowPreview } from "@/types/product";
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_ROWS,
  productCreateSchema,
  productUpdateSchema,
  parseCsvNumber,
  parseCsvStatus,
  skuSchema,
  type ImportColumn,
  type ImportMode,
  type ProductCreateInput,
  type ProductUpdateInput,
} from "@/validators/products";

import { findOrCreateCategoryByName } from "./categories";
import { createProduct, updateProduct } from "./products";
import { csvSafe, csvUnsafe, type SellerCtx } from "./utils";

const REQUIRED_COLUMNS: ImportColumn[] = ["name", "price"];

/** Schema field → CSV column, for error messages. */
const FIELD_TO_COLUMN: Record<string, ImportColumn> = {
  name: "name",
  description: "description",
  price: "price",
  salePrice: "sale_price",
  stockQuantity: "stock",
  lowStockThreshold: "low_stock_threshold",
  sku: "sku",
  weightGrams: "weight_grams",
  status: "status",
  categoryId: "category",
};

const NUMBER_COLUMNS: [ImportColumn, keyof ProductCreateInput, string][] = [
  ["price", "price", "Price"],
  ["sale_price", "salePrice", "Sale price"],
  ["stock", "stockQuantity", "Stock"],
  ["low_stock_threshold", "lowStockThreshold", "Low stock alert"],
  ["weight_grams", "weightGrams", "Weight"],
];

function normalizeHeader(header: string): string {
  return header
    .replace(/^﻿/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

/** Parses CSV text into header-keyed rows. Throws 400 for a missing/oversized/broken file. */
export function parseProductCsv(text: string): { rows: Record<string, string>[]; columns: string[] } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: normalizeHeader,
  });
  const columns = (parsed.meta.fields ?? []).filter(Boolean);
  const missing = REQUIRED_COLUMNS.filter((c) => !columns.includes(c));
  if (missing.length) {
    throw badRequest(
      `The file is missing the column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Download the template to see the expected columns.`,
      undefined,
      "CSV_MISSING_COLUMNS"
    );
  }
  if (parsed.data.length === 0) throw badRequest("The file has no product rows", undefined, "CSV_EMPTY");
  if (parsed.data.length > IMPORT_MAX_ROWS) {
    throw badRequest(`Too many rows: ${parsed.data.length}. Import at most ${IMPORT_MAX_ROWS} products at a time.`, undefined, "CSV_TOO_MANY_ROWS");
  }
  return { rows: parsed.data, columns };
}

interface PreparedRow {
  row: number;
  action: "create" | "update";
  existingId: Types.ObjectId | null;
  category: string | null;
  input: ProductCreateInput & ProductUpdateInput;
  preview: ImportRowPreview;
}

const cell = (raw: Record<string, string>, column: ImportColumn) => csvUnsafe((raw[column] ?? "").trim());

/**
 * CSV bulk import. `dry_run` validates every row and reports errors with row numbers (nothing is
 * saved); `commit` imports the valid rows and skips the rest. A row whose SKU matches an existing
 * product updates it (empty cells keep the current values); other rows create products. Unknown
 * categories are created.
 */
export async function importProductsCsv(ctx: SellerCtx, text: string, mode: ImportMode): Promise<ImportResult> {
  await connectDB();
  const { rows } = parseProductCsv(text);
  const errors: ImportRowError[] = [];
  const prepared: PreparedRow[] = [];

  // Existing products by SKU (one query) and categories by lower-cased name.
  const fileSkus = new Set<string>();
  for (const raw of rows) {
    const parsedSku = skuSchema.safeParse(cell(raw, "sku"));
    if (parsedSku.success && parsedSku.data) fileSkus.add(parsedSku.data);
  }
  const existing = await Product.find({ sellerId: ctx.sellerId, archivedAt: null, sku: { $in: [...fileSkus] } })
    .select("sku price salePrice")
    .lean();
  const bySku = new Map(existing.map((p) => [p.sku as string, p]));
  const categories = await Category.find({ sellerId: ctx.sellerId }).select("name").lean();
  const categoryIds = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c._id]));
  const newCategoryNames = new Map<string, string>();
  const skuFirstRow = new Map<string, number>();

  rows.forEach((raw, index) => {
    const row = index + 2; // header is row 1
    const rowErrors: ImportRowError[] = [];
    const addError = (field: string | undefined, message: string) => rowErrors.push({ row, ...(field ? { field } : {}), message });

    const input: ProductCreateInput & ProductUpdateInput = {} as ProductCreateInput & ProductUpdateInput;
    const name = cell(raw, "name");
    if (!name) addError("name", "Name is required");
    else input.name = name;

    for (const [column, field, label] of NUMBER_COLUMNS) {
      const value = parseCsvNumber(cell(raw, column));
      if (value === undefined) {
        if (column === "price") addError("price", "Price is required");
        continue;
      }
      if (Number.isNaN(value)) addError(column, `${label} must be a number`);
      else (input as Record<string, unknown>)[field] = value;
    }

    const description = cell(raw, "description");
    if (description) input.description = description;

    const status = parseCsvStatus(cell(raw, "status"));
    if (status === null) addError("status", "Status must be active, draft or out_of_stock");
    else if (status) input.status = status;

    let sku: string | null = null;
    const rawSku = cell(raw, "sku");
    if (rawSku) {
      const parsedSku = skuSchema.safeParse(rawSku);
      if (!parsedSku.success) addError("sku", parsedSku.error.issues[0]?.message ?? "Invalid SKU");
      else {
        sku = parsedSku.data;
        const first = skuFirstRow.get(sku);
        if (first) addError("sku", `This SKU is already used on row ${first} of this file`);
        else skuFirstRow.set(sku, row);
      }
    }

    const category = cell(raw, "category") || null;
    if (category && category.length > 80) addError("category", "Category name is too long (max 80)");

    const match = sku ? bySku.get(sku) : undefined;
    const action: "create" | "update" = match ? "update" : "create";

    if (!rowErrors.length) {
      if (action === "create") {
        if (sku) input.sku = sku;
        const result = productCreateSchema.safeParse(input);
        if (!result.success) {
          for (const issue of result.error.issues) addError(FIELD_TO_COLUMN[String(issue.path[0])] ?? String(issue.path[0] ?? ""), issue.message);
        }
      } else {
        const result = productUpdateSchema.safeParse(input);
        if (!result.success) {
          for (const issue of result.error.issues) addError(FIELD_TO_COLUMN[String(issue.path[0])] ?? String(issue.path[0] ?? ""), issue.message);
        } else {
          const price = input.price ?? match!.price;
          const salePrice = input.salePrice !== undefined ? input.salePrice : (match!.salePrice ?? null);
          if (salePrice != null && salePrice >= price) addError("sale_price", "Sale price must be lower than the price");
        }
      }
    }

    if (rowErrors.length) {
      errors.push(...rowErrors);
      return;
    }

    if (category && !categoryIds.has(category.toLowerCase())) newCategoryNames.set(category.toLowerCase(), category);
    prepared.push({
      row,
      action,
      existingId: match?._id ?? null,
      category,
      input,
      preview: {
        row,
        action,
        name: input.name ?? "",
        sku,
        price: input.price ?? 0,
        stockQuantity: input.stockQuantity ?? null,
        category,
      },
    });
  });

  const errorRows = new Set(errors.map((e) => e.row)).size;
  const result: ImportResult = {
    mode,
    totalRows: rows.length,
    validRows: prepared.length,
    errorRows,
    created: prepared.filter((p) => p.action === "create").length,
    updated: prepared.filter((p) => p.action === "update").length,
    newCategories: [...newCategoryNames.values()],
    errors,
    rows: prepared.map((p) => p.preview),
  };
  if (mode === "dry_run") return result;

  // Commit: import valid rows one by one; a row that fails now is reported, the rest continue.
  let created = 0;
  let updated = 0;
  const createdCategories: string[] = [];
  const categoryCache = new Map<string, Types.ObjectId>(categoryIds);
  const imported: ImportRowPreview[] = [];
  for (const p of prepared) {
    try {
      let categoryObjectId: Types.ObjectId | undefined;
      if (p.category) {
        const resolved = await findOrCreateCategoryByName(ctx.sellerId, p.category, categoryCache);
        if (resolved.created) createdCategories.push(p.category);
        categoryObjectId = resolved.id;
      }
      if (p.action === "update" && p.existingId) {
        await updateProduct(ctx, p.existingId, p.input as ProductUpdateInput, { categoryObjectId });
        updated++;
      } else {
        await createProduct(ctx, p.input as ProductCreateInput, { categoryObjectId: categoryObjectId ?? null });
        created++;
      }
      imported.push(p.preview);
    } catch (error) {
      const field = isHttpError(error) && error.errors ? Object.keys(error.errors)[0] : undefined;
      errors.push({
        row: p.row,
        ...(field ? { field: FIELD_TO_COLUMN[field] ?? field } : {}),
        message: isHttpError(error) ? error.message : "Could not save this row",
      });
    }
  }

  return {
    ...result,
    validRows: imported.length,
    errorRows: new Set(errors.map((e) => e.row)).size,
    created,
    updated,
    newCategories: createdCategories,
    errors: errors.sort((a, b) => a.row - b.row),
    rows: imported,
  };
}

// ---------------------------------------------------------------------------
// Export / template
// ---------------------------------------------------------------------------

const BOM = "﻿"; // so Excel opens Urdu names correctly

export async function exportProductsCsv(sellerId: Types.ObjectId): Promise<string> {
  await connectDB();
  const [products, categories] = await Promise.all([
    Product.find({ sellerId, archivedAt: null }).sort({ createdAt: 1, _id: 1 }).lean(),
    Category.find({ sellerId }).select("name").lean(),
  ]);
  const names = new Map(categories.map((c) => [c._id.toString(), c.name]));
  const data = products.map((p) => [
    csvSafe(p.name),
    csvSafe(p.description ?? ""),
    p.price,
    p.salePrice ?? "",
    p.stockQuantity,
    p.lowStockThreshold,
    csvSafe(p.categoryId ? (names.get(p.categoryId.toString()) ?? "") : ""),
    csvSafe(p.sku ?? ""),
    p.weightGrams ?? "",
    p.status,
  ]);
  return BOM + Papa.unparse({ fields: [...IMPORT_COLUMNS], data });
}

export function productCsvTemplate(): string {
  return (
    BOM +
    Papa.unparse({
      fields: [...IMPORT_COLUMNS],
      data: [
        ["Lawn Suit 3-Piece", "Printed lawn with chiffon dupatta", 4500, 3999, 20, 5, "Lawn", "LAWN-001", 600, "active"],
        ["Kids Kurta", "Cotton, ages 2-8", 1800, "", 0, 3, "Kids", "", 250, "draft"],
      ],
    })
  );
}
