import { describe, expect, it } from "vitest";

import { Notification } from "@/models/Notification";
import { Product } from "@/models/Product";
import { User } from "@/models/User";
import { cancelOrder, createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { adjustStock } from "@/services/products/stock";
import { createTestSeller } from "@/test/helpers";

import { OutOfStockError, releaseStock, reserveStock } from "./index";

describe("inventory", () => {
  it("reserves all lines or none and lists every short product", async () => {
    const { user } = await createTestSeller();
    const a = await makeProduct(user._id, { name: "A", stockQuantity: 5 });
    const b = await makeProduct(user._id, { name: "B", stockQuantity: 1 });
    const c = await makeProduct(user._id, { name: "C", stockQuantity: 0 });

    const error = await reserveStock(user._id, [
      { productId: a._id, quantity: 2 },
      { productId: b._id, quantity: 2 },
      { productId: c._id, quantity: 1 },
    ]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OutOfStockError);
    expect((error as OutOfStockError).status).toBe(409);
    expect((error as OutOfStockError).items.map((i) => [i.name, i.available])).toEqual([
      ["B", 1],
      ["C", 0],
    ]);
    expect((error as OutOfStockError).message).toBe("Not enough stock for 2 products: B, C");
    expect((await Product.findById(a._id).lean())!.stockQuantity).toBe(5);

    await reserveStock(user._id, [
      { productId: a._id, quantity: 2 },
      { productId: a._id.toString(), quantity: 3 },
    ]);
    const after = await Product.findById(a._id).lean();
    expect(after!.stockQuantity).toBe(0);
    expect(after!.status).toBe("out_of_stock");
    expect(await Notification.countDocuments({ sellerId: user._id, type: "out_of_stock" })).toBe(1);

    await releaseStock(user._id, [{ productId: a._id, quantity: 4 }]);
    const back = await Product.findById(a._id).lean();
    expect(back!.stockQuantity).toBe(4);
    expect(back!.status).toBe("active");
  });

  it("never touches another seller's product", async () => {
    const { user: owner } = await createTestSeller();
    const { user: other } = await createTestSeller();
    const p = await makeProduct(owner._id, { stockQuantity: 3 });
    await expect(reserveStock(other._id, [{ productId: p._id, quantity: 1 }])).rejects.toBeInstanceOf(OutOfStockError);
    await releaseStock(other._id, [{ productId: p._id, quantity: 5 }]);
    expect((await Product.findById(p._id).lean())!.stockQuantity).toBe(3);
  });

  it("keeps drafts as drafts and respects the low-stock alert setting", async () => {
    const { user } = await createTestSeller();
    await User.updateOne({ _id: user._id }, { $set: { "settings.lowStockAlerts": false } });
    const draft = await makeProduct(user._id, { status: "draft", stockQuantity: 1 });
    await reserveStock(user._id, [{ productId: draft._id, quantity: 1 }]);
    expect((await Product.findById(draft._id).lean())!.status).toBe("draft");
    expect(await Notification.countDocuments({ sellerId: user._id })).toBe(0);
  });

  it("orders and manual stock changes share one alert: no duplicate for the same crossing", async () => {
    const { user } = await createTestSeller();
    const actor = sellerActor(user._id);
    const ctx = { sellerId: user._id, actor };
    const p = await makeProduct(user._id, { name: "Chiffon dupatta", stockQuantity: 6, lowStockThreshold: 5 });
    const count = (type: "low_stock" | "out_of_stock") => Notification.countDocuments({ sellerId: user._id, type });

    // An order takes it below the threshold → one low-stock alert.
    const order = await createOrder(user._id, orderInput([{ productId: p._id.toString(), quantity: 2 }]), actor); // 4 left
    expect(await count("low_stock")).toBe(1);
    expect((await Product.findById(p._id).lean())!.stockAlert).toBe("low");

    // A manual change that keeps it low must not alert again.
    await adjustStock(ctx, p._id, { mode: "remove", quantity: 1 }); // 3 left
    await reserveStock(user._id, [{ productId: p._id, quantity: 1 }]); // 2 left
    expect(await count("low_stock")).toBe(1);

    // Running out is a new, worse crossing → one out-of-stock alert, from either path.
    await reserveStock(user._id, [{ productId: p._id, quantity: 2 }]); // 0 left
    await adjustStock(ctx, p._id, { mode: "set", quantity: 0 });
    expect(await count("out_of_stock")).toBe(1);

    // Cancelling puts stock back above the threshold and re-arms the alert.
    await adjustStock(ctx, p._id, { mode: "set", quantity: 4 });
    await cancelOrder(user._id, order.id, actor); // 4 + 2 = 6 → above 5
    expect((await Product.findById(p._id).lean())!.stockAlert).toBeNull();
    await createOrder(user._id, orderInput([{ productId: p._id.toString(), quantity: 2 }]), actor); // 4 left
    expect(await count("low_stock")).toBe(2);
  });
});
