/**
 * Stock reservation. Every decrement is a conditional `$inc` (`stockQuantity >= qty`), so two
 * customers can never buy the same last item: inside a transaction the loser either sees a write
 * conflict (retried by the driver) or finds the stock already gone and gets an `OutOfStockError`.
 */
import { Types, type ClientSession } from "mongoose";

import { HttpError, type FieldErrors } from "@/lib/api/errors";
import { Notification } from "@/models/Notification";
import { Product, syncStockStatus } from "@/models/Product";
import { User } from "@/models/User";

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

interface StockChange {
  productId: Types.ObjectId;
  name: string;
  before: number;
  after: number;
  threshold: number;
}

/**
 * Atomically decrements stock for every line. All lines succeed or none do (transaction):
 * on any shortfall it throws `OutOfStockError` listing every short product.
 * Afterwards product status is re-synced (0 → out_of_stock) and low-stock alerts are created.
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
    const changes: StockChange[] = [];

    for (const [productId, quantity] of totals) {
      const updated = await Product.findOneAndUpdate(
        { _id: productId, sellerId: sellerObjectId, stockQuantity: { $gte: quantity } },
        { $inc: { stockQuantity: -quantity } },
        { session, returnDocument: "after", projection: { name: 1, stockQuantity: 1, lowStockThreshold: 1 } }
      ).lean();

      if (!updated) {
        const current = await Product.findOne({ _id: productId, sellerId: sellerObjectId }, { name: 1, stockQuantity: 1 }, { session }).lean();
        failures.push({ productId, name: current?.name ?? "This product", requested: quantity, available: Math.max(0, current?.stockQuantity ?? 0) });
        continue;
      }
      changes.push({
        productId: updated._id,
        name: updated.name,
        before: updated.stockQuantity + quantity,
        after: updated.stockQuantity,
        threshold: updated.lowStockThreshold ?? 0,
      });
    }

    if (failures.length) throw new OutOfStockError(failures);

    for (const change of changes) await syncStockStatus(change.productId, { session });
    await notifyStockAlerts(sellerObjectId, changes, session);
  }, options.session);
}

/** Puts stock back (cancel, return, smaller edit). Re-syncs status (out_of_stock → active). */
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
      if (res.matchedCount) await syncStockStatus(productId, { session });
    }
  }, options.session);
}

/** Low-stock / out-of-stock notifications, only when a change crosses the threshold. */
async function notifyStockAlerts(sellerId: Types.ObjectId, changes: StockChange[], session: ClientSession) {
  const alerts = changes.filter((c) => (c.after <= 0 && c.before > 0) || (c.after <= c.threshold && c.before > c.threshold));
  if (!alerts.length) return;

  const seller = await User.findById(sellerId, { "settings.lowStockAlerts": 1 }, { session }).lean();
  if (seller?.settings?.lowStockAlerts === false) return;

  const docs = alerts.map((c) =>
    c.after <= 0
      ? {
          sellerId,
          type: "out_of_stock" as const,
          severity: "error" as const,
          title: `${c.name} is out of stock`,
          body: "Customers can't order it until you add stock.",
          link: "/dashboard/products",
          data: { productId: c.productId.toString(), stockQuantity: c.after },
        }
      : {
          sellerId,
          type: "low_stock" as const,
          severity: "warning" as const,
          title: `Low stock: ${c.name}`,
          body: `Only ${c.after} left.`,
          link: "/dashboard/products",
          data: { productId: c.productId.toString(), stockQuantity: c.after, threshold: c.threshold },
        }
  );
  await Notification.insertMany(docs, { session });
}
