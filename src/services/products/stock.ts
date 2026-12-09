import type { ClientSession, Types } from "mongoose";

import { HttpError, notFound } from "@/lib/api";
import { auditEntry } from "@/lib/audit";
import { connectDB } from "@/lib/db";
import Notification from "@/models/Notification";
import Product, { syncStockStatus, type StockAlertLevel } from "@/models/Product";
import User from "@/models/User";
import type { Product as ProductDTO } from "@/types/product";
import { stockAdjustSchema, type StockAdjustInput } from "@/validators/products";

import { serializeProduct } from "./serialize";
import type { SellerCtx } from "./utils";

const RANK: Record<string, number> = { none: 0, low: 1, out: 2 };

/** Alert level for a stock count: "out" at 0, "low" at/below the threshold, otherwise null. */
export function stockAlertLevel(stockQuantity: number, lowStockThreshold: number): StockAlertLevel | null {
  if (stockQuantity <= 0) return "out";
  if (stockQuantity <= lowStockThreshold) return "low";
  return null;
}

/**
 * Creates a low-stock / out-of-stock notification when a product's stock gets worse than the
 * last alert (none → low → out). No duplicates while stock stays low; the alert resets once
 * stock is back above the threshold. Safe to call after any stock change (orders included).
 * Returns the level that was notified, or null.
 */
export async function checkStockAlert(
  productId: Types.ObjectId | string,
  options: { session?: ClientSession } = {}
): Promise<StockAlertLevel | null> {
  await connectDB();
  const { session } = options;
  const p = await Product.findById(productId)
    .select("sellerId name stockQuantity lowStockThreshold stockAlert archivedAt")
    .session(session ?? null)
    .lean();
  if (!p || p.archivedAt) return null;

  const level = stockAlertLevel(p.stockQuantity, p.lowStockThreshold);
  const previous = p.stockAlert ?? null;
  if (level === previous) return null;

  // Improving (out → low) or recovered (→ null): remember the new level silently.
  if (RANK[level ?? "none"] < RANK[previous ?? "none"]) {
    await Product.updateOne({ _id: p._id, stockAlert: previous }, { $set: { stockAlert: level } }, { session });
    return null;
  }

  // Getting worse: only the caller that flips the flag sends the notification.
  const claimed = await Product.updateOne({ _id: p._id, stockAlert: previous }, { $set: { stockAlert: level } }, { session });
  if (claimed.modifiedCount === 0) return null;

  const seller = await User.findById(p.sellerId).select("settings.lowStockAlerts").session(session ?? null).lean();
  if (seller?.settings?.lowStockAlerts === false) return null;

  const out = level === "out";
  await Notification.create(
    [
      {
        sellerId: p.sellerId,
        type: out ? "out_of_stock" : "low_stock",
        severity: out ? "error" : "warning",
        title: out ? `${p.name} is out of stock` : `${p.name} is running low`,
        body: out
          ? "Customers can't order it until you add stock."
          : `Only ${p.stockQuantity} left (alert at ${p.lowStockThreshold}). Restock soon.`,
        link: `/dashboard/products?search=${encodeURIComponent(p.name)}`,
        data: { productId: p._id.toString(), stockQuantity: p.stockQuantity, lowStockThreshold: p.lowStockThreshold },
        dedupeKey: `stock:${p._id.toString()}:${level}:${Date.now()}`,
      },
    ],
    { session }
  );
  return level;
}

/**
 * Manual stock change from the product screens: set to N, add N or remove N (never below 0).
 * Writes an audit entry, re-applies the active/out_of_stock toggle and checks stock alerts.
 */
export async function adjustStock(ctx: SellerCtx, productId: Types.ObjectId, input: StockAdjustInput): Promise<ProductDTO> {
  await connectDB();
  const { mode, quantity, reason } = stockAdjustSchema.parse(input);
  const filter: Record<string, unknown> = { _id: productId, sellerId: ctx.sellerId, archivedAt: null };
  if (mode === "remove") filter.stockQuantity = { $gte: quantity };

  const update =
    mode === "set" ? { $set: { stockQuantity: quantity } } : { $inc: { stockQuantity: mode === "add" ? quantity : -quantity } };

  const before = await Product.findOneAndUpdate(filter, update, { returnDocument: "before" }).select("stockQuantity").lean();
  if (!before) {
    const current = await Product.findOne({ _id: productId, sellerId: ctx.sellerId, archivedAt: null }).select("stockQuantity").lean();
    if (!current) throw notFound("Product not found");
    throw new HttpError(400, `You can't remove ${quantity}: only ${current.stockQuantity} in stock`, {
      code: "INSUFFICIENT_STOCK",
      errors: { quantity: [`Only ${current.stockQuantity} in stock`] },
    });
  }

  const from = before.stockQuantity;
  const to = mode === "set" ? quantity : mode === "add" ? from + quantity : from - quantity;
  await Product.updateOne(
    { _id: productId },
    { $push: { auditLog: auditEntry(ctx.actor, `stock.${mode}`, { stockQuantity: { from, to } }, reason || undefined) } }
  );
  await syncStockStatus(productId);
  await checkStockAlert(productId);

  const fresh = await Product.findById(productId).lean();
  if (!fresh) throw notFound("Product not found");
  return serializeProduct(ctx.sellerId, fresh);
}
