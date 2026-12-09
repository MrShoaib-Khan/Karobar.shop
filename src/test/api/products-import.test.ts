import { describe, expect, it } from "vitest";

import * as importRoute from "@/app/(backend)/api/products/import/route";
import * as templateRoute from "@/app/(backend)/api/products/import/template/route";
import * as exportRoute from "@/app/(backend)/api/products/export/route";
import Category from "@/models/Category";
import Product from "@/models/Product";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

import { newCategory, newProduct } from "./products-helpers";

function importCsv(cookie: string, csv: string, mode?: "dry_run" | "commit", filename = "products.csv") {
  const form = new FormData();
  form.append("file", new File([csv], filename, { type: "text/csv" }));
  if (mode) form.append("mode", mode);
  return callRoute(importRoute.POST, makeRequest("/api/products/import", { cookie, formData: form, method: "POST" }));
}

const HEADER = "name,description,price,sale_price,stock,low_stock_threshold,category,sku,weight_grams,status";

describe("CSV import", () => {
  it("dry run reports per-row errors with row numbers and saves nothing", async () => {
    const seller = await createTestSeller();
    const csv = [
      HEADER,
      "Lawn Suit,Printed,4500,3999,20,5,Lawn,LAWN-1,600,active",
      ",No name,100,,1,,,,,", // row 3: name missing
      "Bad Price,,abc,,1,,,,,", // row 4: price not a number
      "Sale Too High,,1000,1200,1,,,,,", // row 5
      "Weird Status,,1000,,1,,,,,sold", // row 6
      "Dup SKU,,1000,,1,,,LAWN-1,,", // row 7: sku repeated
      '"Rs Price, quoted","Multi, comma","Rs 2,500",,3,,Kids,,250,Draft', // row 8: ok
    ].join("\n");
    const res = await importCsv(seller.cookie, csv);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data).toMatchObject({ mode: "dry_run", totalRows: 7, validRows: 2, errorRows: 5, created: 2, updated: 0 });
    expect(data.newCategories.sort()).toEqual(["Kids", "Lawn"]);
    const byRow = Object.fromEntries(data.errors.map((e: { row: number; field: string }) => [e.row, e.field]));
    expect(byRow).toEqual({ 3: "name", 4: "price", 5: "sale_price", 6: "status", 7: "sku" });
    expect(data.rows.map((r: { row: number; price: number }) => [r.row, r.price])).toEqual([
      [2, 4500],
      [8, 2500],
    ]);
    expect(await Product.countDocuments({ sellerId: seller.user._id })).toBe(0);
    expect(await Category.countDocuments({ sellerId: seller.user._id })).toBe(0);
  });

  it("commit creates products and categories, and updates by SKU", async () => {
    const seller = await createTestSeller();
    await newCategory(seller.cookie, "lawn");
    const existing = await newProduct(seller.cookie, { name: "Old Name", price: 3000, stockQuantity: 9, sku: "LAWN-1", description: "Keep me" });

    const csv = [
      HEADER,
      "Lawn Suit,,4500,3999,20,5,LAWN,lawn-1,600,", // update (SKU match, case-insensitive), empty cells keep values
      "Kids Kurta,Cotton,1800,,0,3,Kids,,250,", // create, new category, 0 stock → out_of_stock
      "Shawl,,2500,,4,,Kids,SHAWL-9,,draft", // create draft
      "Broken,,-5,,,,,,,", // invalid
    ].join("\r\n");
    const res = await importCsv(seller.cookie, csv, "commit");
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ mode: "commit", totalRows: 4, validRows: 3, errorRows: 1, created: 2, updated: 1, newCategories: ["Kids"] });
    expect(res.body.data.errors).toEqual([{ row: 5, field: "price", message: expect.any(String) }]);

    const updated = await Product.findById(existing.id).lean();
    expect(updated).toMatchObject({ name: "Lawn Suit", price: 4500, salePrice: 3999, stockQuantity: 20, description: "Keep me", weightGrams: 600 });
    const lawn = await Category.findOne({ sellerId: seller.user._id, name: "lawn" }).lean();
    expect(updated!.categoryId!.toString()).toBe(lawn!._id.toString());

    const kurta = await Product.findOne({ sellerId: seller.user._id, name: "Kids Kurta" }).lean();
    expect(kurta).toMatchObject({ status: "out_of_stock", lowStockThreshold: 3, weightGrams: 250 });
    expect(kurta!.sku).toMatch(/^KID-\d{4}$/);
    const shawl = await Product.findOne({ sellerId: seller.user._id, sku: "SHAWL-9" }).lean();
    expect(shawl!.status).toBe("draft");
    expect(await Category.countDocuments({ sellerId: seller.user._id })).toBe(2);
    expect(await Product.countDocuments({ sellerId: seller.user._id })).toBe(3);

    // Importing the same file again updates instead of duplicating SKU rows.
    const again = await importCsv(seller.cookie, csv, "commit");
    expect(again.body.data).toMatchObject({ created: 1, updated: 2 });
  });

  it("round-trips an export", async () => {
    const seller = await createTestSeller();
    await newProduct(seller.cookie, { name: "=Formula", sku: "F-1", stockQuantity: 3 });
    const exported = await callRoute(exportRoute.GET, makeRequest("/api/products/export", { cookie: seller.cookie }));
    const res = await importCsv(seller.cookie, exported.body as string, "commit");
    expect(res.body.data).toMatchObject({ updated: 1, created: 0, errorRows: 0 });
    expect((await Product.findOne({ sellerId: seller.user._id, sku: "F-1" }).lean())!.name).toBe("=Formula");
  });

  it("rejects bad files", async () => {
    const seller = await createTestSeller();
    const missing = await importCsv(seller.cookie, "title,cost\nA,1");
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe("CSV_MISSING_COLUMNS");

    expect((await importCsv(seller.cookie, `${HEADER}\n`)).body.code).toBe("CSV_EMPTY");

    const tooMany = [HEADER, ...Array.from({ length: 1001 }, (_, i) => `P${i},,100,,1,,,,,`)].join("\n");
    expect((await importCsv(seller.cookie, tooMany)).body.code).toBe("CSV_TOO_MANY_ROWS");

    const huge = `${HEADER}\n` + `"${"x".repeat(2 * 1024 * 1024)}",,1,,,,,,,`;
    expect((await importCsv(seller.cookie, huge)).body.code).toBe("FILE_TOO_LARGE");

    expect((await importCsv(seller.cookie, "a", undefined, "products.xlsx")).body.code).toBe("INVALID_FILE_TYPE");
    expect((await importCsv(seller.cookie, `${HEADER}\nA,,1,,,,,,,`, "commit" as const)).status).toBe(200);

    const badMode = new FormData();
    badMode.append("file", new File([`${HEADER}\nA,,1,,,,,,,`], "p.csv", { type: "text/csv" }));
    badMode.append("mode", "yolo");
    expect((await callRoute(importRoute.POST, makeRequest("/api/products/import", { cookie: seller.cookie, formData: badMode, method: "POST" }))).status).toBe(400);
    expect((await importCsv("", `${HEADER}\nA,,1,,,,,,,`)).status).toBe(401);
  });

  it("serves a template that imports cleanly", async () => {
    const seller = await createTestSeller();
    const tpl = await callRoute(templateRoute.GET, makeRequest("/api/products/import/template", { cookie: seller.cookie }));
    expect(tpl.status).toBe(200);
    expect(tpl.headers.get("content-disposition")).toContain("attachment");
    const dry = await importCsv(seller.cookie, tpl.body as string);
    expect(dry.body.data).toMatchObject({ totalRows: 2, validRows: 2, errorRows: 0 });
  });
});
