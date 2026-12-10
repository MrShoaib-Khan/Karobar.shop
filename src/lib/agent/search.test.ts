/** The AI's product search on a large catalogue: every match is ranked, not a sample. */
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";

import { Category } from "@/models/Category";
import { Product } from "@/models/Product";
import { createTestSeller } from "@/test/helpers";

import { searchProductsFor } from "./tools";

let n = 0;
const doc = (sellerId: Types.ObjectId, name: string, extra: Record<string, unknown> = {}) => {
  n += 1;
  return { sellerId, name, slug: `p-${n}`, price: 2500, stockQuantity: 10, status: "active", ...extra };
};

async function bigShop() {
  const { user } = await createTestSeller();
  const sellerId = user._id as Types.ObjectId;
  // 3,000 products that all share the word "suit", inserted before the ones customers ask for.
  const filler = Array.from({ length: 3000 }, (_, i) =>
    doc(sellerId, `Cotton suit ${i + 1}`, { tags: ["suit", "cotton"], description: "Everyday cotton suit, 3 piece." })
  );
  await Product.insertMany(filler);
  return sellerId;
}

describe("searchProductsFor on a large catalogue", () => {
  it("finds the best match behind thousands of products that share a word", async () => {
    const sellerId = await bigShop();
    await Product.insertMany([
      doc(sellerId, "Black lawn suit", { price: 4200, sku: "KS-778" }),
      doc(sellerId, "Lawn suit (maroon)", { price: 3900 }),
    ]);

    const t0 = Date.now();
    const r = await searchProductsFor(sellerId, "black lawn suit");
    const ms = Date.now() - t0;
    expect(r.matched).toBe(true);
    expect(r.products[0]).toMatchObject({ name: "Black lawn suit", price: 4200 });
    expect(r.products[1].name).toBe("Lawn suit (maroon)");
    expect(r.products).toHaveLength(5);
    expect(ms).toBeLessThan(5000);

    // Plural words and SKUs find it too.
    expect((await searchProductsFor(sellerId, "black lawn suits")).products[0].name).toBe("Black lawn suit");
    expect((await searchProductsFor(sellerId, "ks-778")).products[0].name).toBe("Black lawn suit");
  });

  it("puts in-stock products above sold-out ones, but still finds a sold-out exact match", async () => {
    const sellerId = await bigShop();
    await Product.insertMany([
      doc(sellerId, "Velvet shawl", { status: "out_of_stock", stockQuantity: 0 }),
      doc(sellerId, "Embroidered suit red", { status: "out_of_stock", stockQuantity: 0 }),
      doc(sellerId, "Embroidered suit red", { stockQuantity: 4 }),
      doc(sellerId, "Hidden draft suit red", { status: "draft" }),
    ]);

    const red = await searchProductsFor(sellerId, "embroidered suit red");
    expect(red.products.slice(0, 2).map((p) => [p.name, p.inStock])).toEqual([
      ["Embroidered suit red", true],
      ["Embroidered suit red", false],
    ]);
    expect(red.products.map((p) => p.name)).not.toContain("Hidden draft suit red");

    const shawl = await searchProductsFor(sellerId, "velvet shawl");
    expect(shawl.matched).toBe(true);
    expect(shawl.products[0].name).toBe("Velvet shawl");
  });

  it("matches the category and tags, and suggests in-stock products when nothing matches", async () => {
    const sellerId = await bigShop();
    const shoes = await Category.create({ sellerId, name: "Shoes", slug: "shoes" });
    await Product.insertMany([
      doc(sellerId, "Kolhapuri chappal", { categoryId: shoes._id }),
      doc(sellerId, "Khussa gold", { tags: ["joota", "wedding"] }),
    ]);
    expect((await searchProductsFor(sellerId, "shoes")).products[0].name).toBe("Kolhapuri chappal");
    expect((await searchProductsFor(sellerId, "joota")).products[0].name).toBe("Khussa gold");

    const none = await searchProductsFor(sellerId, "bridal lehnga");
    expect(none).toMatchObject({ matched: false, products: [] });
    expect(none.suggestions?.length).toBeGreaterThan(0);
  });
});
