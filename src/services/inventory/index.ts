/**
 * Stock reservation. Every decrement is a conditional `$inc` (`stockQuantity >= qty`), so two
 * customers can never buy the same last item: inside a transaction the loser either sees a write
 * conflict (retried by the driver) or finds the stock already gone and gets an `OutOfStockError`.
 */
import { Types, type ClientSession } from "mongoose";

import { HttpError, type FieldErrors } from "@/lib/api/errors";
import { Product, syncStockStatus } from "@/models/Product";

import { checkStockAlert } from "../products/stock";
import { runInTransaction } from "./transaction";

export { runInTransaction };

export interface StockLine {
  productId: Types.ObjectId | string;
  quantity: number;
}

export interface OutOfStockItem {
  productId: string;
  name: string;
  requested: number;
  available: number;
}

/** Thrown by `reserveStock` when any product lacks stock. Nothing was changed. HTTP 409. */
export class OutOfStockError extends HttpError {
  readonly items: OutOfStockItem[];

  constructor(items: OutOfStockItem[], errors?: FieldErrors) {
    super(409, outOfStockMessage(items), { code: "OUT_OF_STOCK", errors });
    this.name = "OutOfStockError";
    this.items = items;
  }
}

export function isOutOfStockError(error: unknown): error is OutOfStockError {
  return error instanceof OutOfStockError;
}

/** "Only 2 left" / "Out of stock" for one product. */
export function stockShortfallText(item: Pick<OutOfStockItem, "available">): string {
  return item.available <= 0 ? "Out of stock" : `Only ${item.available} left`;
}

function outOfStockMessage(items: OutOfStockItem[]): string {
  if (items.length === 1) {
    const [item] = items;
    return item.available <= 0 ? `${item.name} is out of stock` : `Only ${item.available} left of ${item.name}`;
  }
  return `Not enough stock for ${items.length} products: ${items.map((i) => i.name).join(", ")}`;
}

/** Sums quantities per product (the same product can appear on several lines, e.g. two sizes). */
export function groupStockLines(lines: StockLine[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const line of lines) {
    if (line.quantity <= 0) continue;
    const key = line.productId.toString();
    totals.set(key, (totals.get(key) ?? 0) + line.quantity);
  }
  return totals;
}

/**
 * Atomically decrements stock for every line. All lines succeed or none do (transaction):
 * on any shortfall it throws `OutOfStockError` listing every short product.
 * Afterwards product status is re-synced (0 → out_of_stock) and low/out-of-stock alerts go through
 * `checkStockAlert` — the one alert implementation, shared with manual stock changes.
 */
export async function reserveStock(
  sellerId: Types.ObjectId | string,
  lines: StockLine[],
  options: { session?: ClientSession | null } = {}
): Promise<void> {
  const totals = groupStockLines(lines);
  if (!totals.size) return;
  const sellerObjectId = new Types.ObjectId(sellerId.toString());

  await runInTransaction(async (session) => {
    const failures: OutOfStockItem[] = [];
    const changed: Types.ObjectId[] = [];

    for (const [productId, quantity] of totals) {
      const updated = await Product.findOneAndUpdate(
        { _id: productId, sellerId: sellerObjectId, stockQuantity: { $gte: quantity } },
        { $inc: { stockQuantity: -quantity } },
        { session, returnDocument: "after", projection: { _id: 1 } }
      ).lean();

      if (!updated) {
        const current = await Product.findOne({ _id: productId, sellerId: sellerObjectId }, { name: 1, stockQuantity: 1 }, { session }).lean();
        failures.push({ productId, name: current?.name ?? "This product", requested: quantity, available: Math.max(0, current?.stockQuantity ?? 0) });
        continue;
      }
      changed.push(updated._id);
    }

    if (failures.length) throw new OutOfStockError(failures);

    for (const productId of changed) {
      await syncStockStatus(productId, { session });
      await checkStockAlert(productId, { session });
    }
  }, options.session);
}

/**
 * Puts stock back (cancel, return, smaller edit). Re-syncs status (out_of_stock → active) and lets
 * `checkStockAlert` lower the remembered alert level, so the next real drop alerts again.
 */
export async function releaseStock(
  sellerId: Types.ObjectId | string,
  lines: StockLine[],
  options: { session?: ClientSession | null } = {}
): Promise<void> {
  const totals = groupStockLines(lines);
  if (!totals.size) return;
  const sellerObjectId = new Types.ObjectId(sellerId.toString());

  await runInTransaction(async (session) => {
    for (const [productId, quantity] of totals) {
      const res = await Product.updateOne({ _id: productId, sellerId: sellerObjectId }, { $inc: { stockQuantity: quantity } }, { session });
      if (!res.matchedCount) continue;
      await syncStockStatus(productId, { session });
      await checkStockAlert(productId, { session });
    }
  }, options.session);
}
