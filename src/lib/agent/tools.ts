/**
 * The agent's tools. Every query is scoped to the seller; prices and stock come straight from the
 * database, and orders go through the real order service (`actor: { type: "agent" }`).
 */
import { createHash } from "node:crypto";

import { tool } from "ai";
import mongoose, { Types } from "mongoose";
import { z } from "zod";

import { CHANNEL_LABELS, type ChannelType } from "@/constants/channels";
import { DEFAULT_COD_LIMIT, ORDER_STATUS_LABELS, type OrderStatus } from "@/constants/orders";
import { offeredMethods, PAYMENT_METHOD_LABELS } from "@/constants/payments";
import { isHttpError } from "@/lib/api/errors";
import { connectDB } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { Category } from "@/models/Category";
import { Order, type IOrder } from "@/models/Order";
import { Product, unitPriceFor, type IProduct, type ProductStatus } from "@/models/Product";
import { User } from "@/models/User";
import { findCustomerByPhone } from "@/services/customers";
import { createOrder, getOrderByNumber, isOutOfStockError } from "@/services/orders";
import { formatDate, formatRs, itemLabel } from "@/services/orders/format";
import type { OrderDTO } from "@/types/order";

import type { AgentState, ConversationSnapshot, OrderQuote } from "./store";

export const AGENT_PAYMENT_METHODS = ["cod", "bank_transfer", "jazzcash", "easypaisa"] as const;
type AgentPaymentMethod = (typeof AGENT_PAYMENT_METHODS)[number];
/** What the AI may offer right now (hidden methods never reach the model's tool schema). */
const AGENT_METHOD_CHOICES = offeredMethods(AGENT_PAYMENT_METHODS) as [AgentPaymentMethod, ...AgentPaymentMethod[]];

export interface ToolCallLog {
  name: string;
  input: unknown;
  ok: boolean;
  code?: string;
  ms: number;
}

export interface AgentToolContext {
  sellerId: Types.ObjectId;
  channelType: ChannelType;
  customerHandle: string;
  conversationId: string | null;
  /** Playground: orders are validated by the real service, then rolled back. */
  test: boolean;
  agentName: string;
  canCreateOrders: boolean;
  confirmBeforeOrder: boolean;
  shopOpen: boolean;
  nextOpenLabel: string | null;
  /** Identifies this inbound message; a confirmation must come in a later turn than its summary. */
  turnId: string;
  snapshot: ConversationSnapshot;
  /** Mutable working memory, saved by the engine after the turn. */
  state: AgentState;
  /** Filled in by the tools during the turn. */
  turn: {
    handoffReason: string | null;
    toolCalls: ToolCallLog[];
    /** Raw tool outputs of this turn (the price guard reads every number in them). */
    outputs: unknown[];
    createdOrder: Record<string, unknown> | null;
    orderIds: string[];
    customerId: string | null;
  };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(
  `a an the is are am do does you your have has had of for in on at to me my i we our it this that these those what which how much many price prices rate rates cost
   available availability stock show see list send all any some please plz pls want need looking buy get tell about can could would any other more new
   ye yeh wo woh kya kia kitne kitna kitni ka ki ke ko se mein mai main hai hain hy ho aap ap apke apka apki aapke aapka aapki pass paas
   mujhe mujhy chahiye chahye chaiye bhai ji jee g koi kuch hamein humein dikhao dikhayen batao bataen bata kitnay wala wali wale walay hay
   products product items item cheez cheezen saman maal collection`.split(/\s+/).filter(Boolean)
);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Search words from a customer question ("ye lawn suit kitne ka hai?" → ["lawn", "suit"]). */
export function searchTerms(query: string): string[] {
  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
  const stems = words.map((w) => (w.length > 4 && w.endsWith("es") && /(ss|sh|ch|x)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
  return [...new Set(stems)].slice(0, 6);
}

type LeanProduct = Pick<IProduct, "_id" | "name" | "price" | "salePrice" | "stockQuantity" | "status" | "variants" | "tags" | "categoryId" | "description" | "sku">;

const PRODUCT_FIELDS = { name: 1, price: 1, salePrice: 1, stockQuantity: 1, status: 1, variants: 1, tags: 1, categoryId: 1, description: 1, sku: 1 } as const;
/** Products a customer can see: not drafts, not archived. */
const visible = (sellerId: Types.ObjectId) => ({ sellerId, archivedAt: null, status: { $in: ["active", "out_of_stock"] as ProductStatus[] } });

async function categoryNames(sellerId: Types.ObjectId, ids: (Types.ObjectId | null | undefined)[]): Promise<Map<string, string>> {
  const list = ids.filter((id): id is Types.ObjectId => Boolean(id));
  if (!list.length) return new Map();
  const rows = await Category.find({ sellerId, _id: { $in: list } }, { name: 1 }).lean();
  return new Map(rows.map((c) => [c._id.toString(), c.name]));
}

export function productForAgent(p: LeanProduct, categories: Map<string, string> = new Map(), detailed = false) {
  const price = p.salePrice ?? p.price;
  const inStock = p.status !== "out_of_stock" && p.stockQuantity > 0;
  return {
    id: p._id.toString(),
    name: p.name,
    price,
    priceText: formatRs(price),
    ...(p.salePrice != null && p.salePrice < p.price ? { onSale: true, regularPrice: p.price } : {}),
    inStock,
    stock: Math.max(0, p.stockQuantity),
    category: p.categoryId ? categories.get(p.categoryId.toString()) ?? null : null,
    variants: (p.variants ?? []).map((v) => ({
      name: v.name,
      options: v.options.map((option) => ({ option, price: Math.max(0, price + (v.priceModifier ?? 0)) })),
    })),
    ...(detailed ? { description: (p.description ?? "").slice(0, 600), tags: p.tags ?? [] } : {}),
  };
}

export type AgentProduct = ReturnType<typeof productForAgent>;

export async function searchProductsFor(sellerId: Types.ObjectId, query: string, limit = 5): Promise<{ products: AgentProduct[]; suggestions?: AgentProduct[]; matched: boolean }> {
  await connectDB();
  const terms = searchTerms(query);
  const latest = async () => {
    const rows = await Product.find({ ...visible(sellerId), status: "active" as ProductStatus, stockQuantity: { $gt: 0 } }, PRODUCT_FIELDS)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean<LeanProduct[]>();
    const cats = await categoryNames(sellerId, rows.map((r) => r.categoryId));
    return rows.map((r) => productForAgent(r, cats));
  };
  if (!terms.length) return { products: await latest(), matched: false };

  // Rank every matching product in the database (not a sample), so the best match is found
  // in a catalogue of thousands. Order: products matching more of the customer's words, then
  // more of them in the name, then in stock, then a field-weighted score (name/SKU 3, tags and
  // category 2, description 1), then name.
  const re = new RegExp(terms.map(escapeRe).join("|"), "i");
  const cats = await Category.find({ sellerId, name: re }, { name: 1 }).lean();
  const matchers = terms.map((t) => {
    const regex = escapeRe(t);
    const has = (input: unknown) => ({ $regexMatch: { input: { $ifNull: [input, ""] }, regex, options: "i" } });
    const catIds = cats.filter((c) => c.name.toLowerCase().includes(t)).map((c) => c._id);
    return {
      name: has("$name"),
      sku: has("$sku"),
      tags: { $anyElementTrue: [{ $map: { input: { $ifNull: ["$tags", []] }, as: "tag", in: has("$$tag") } }] },
      category: { $in: ["$categoryId", catIds] },
      description: has("$description"),
    };
  });
  const when = (cond: unknown, points: number) => ({ $cond: [cond, points, 0] });
  const rows = await Product.aggregate<LeanProduct>([
    { $match: { ...visible(sellerId), $or: [{ name: re }, { tags: re }, { sku: re }, { description: re }, ...(cats.length ? [{ categoryId: { $in: cats.map((c) => c._id) } }] : [])] } },
    {
      $addFields: {
        _words: { $add: matchers.map((m) => when({ $or: [m.name, m.sku, m.tags, m.category, m.description] }, 1)) },
        _nameWords: { $add: matchers.map((m) => when(m.name, 1)) },
        _inStock: when({ $and: [{ $eq: ["$status", "active"] }, { $gt: ["$stockQuantity", 0] }] }, 1),
        _score: { $add: matchers.flatMap((m) => [when(m.name, 3), when(m.sku, 3), when(m.tags, 2), when(m.category, 2), when(m.description, 1)]) },
      },
    },
    { $sort: { _words: -1, _nameWords: -1, _inStock: -1, _score: -1, name: 1, _id: 1 } },
    { $limit: limit },
    { $project: PRODUCT_FIELDS },
  ]);

  const catNames = await categoryNames(sellerId, rows.map((r) => r.categoryId));
  const ranked = rows.map((p) => productForAgent(p, catNames));
  if (!ranked.length) return { products: [], suggestions: await latest(), matched: false };
  return { products: ranked, matched: true };
}

async function loadProduct(sellerId: Types.ObjectId, id: string): Promise<LeanProduct | null> {
  if (!/^[0-9a-f]{24}$/i.test(id)) return null;
  return Product.findOne({ _id: new Types.ObjectId(id), ...visible(sellerId) }, PRODUCT_FIELDS).lean<LeanProduct>();
}

export async function alternativesFor(sellerId: Types.ObjectId, productId: string, limit = 4): Promise<AgentProduct[]> {
  await connectDB();
  const base = /^[0-9a-f]{24}$/i.test(productId) ? await Product.findOne({ _id: new Types.ObjectId(productId), sellerId }, PRODUCT_FIELDS).lean<LeanProduct>() : null;
  const inStock = { ...visible(sellerId), status: "active" as ProductStatus, stockQuantity: { $gt: 0 }, ...(base ? { _id: { $ne: base._id } } : {}) };
  let rows: LeanProduct[] = [];
  if (base?.categoryId) rows = await Product.find({ ...inStock, categoryId: base.categoryId }, PRODUCT_FIELDS).sort({ createdAt: -1 }).limit(limit).lean<LeanProduct[]>();
  if (!rows.length && base?.tags?.length) rows = await Product.find({ ...inStock, tags: { $in: base.tags } }, PRODUCT_FIELDS).sort({ createdAt: -1 }).limit(limit).lean<LeanProduct[]>();
  const cats = await categoryNames(sellerId, rows.map((r) => r.categoryId));
  return rows.map((r) => productForAgent(r, cats));
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

type Selection = { name: string; option: string }[];

/** Matches "M", "Size: M", "medium red", "M, Red" against the product's options. */
export function resolveVariant(product: Pick<IProduct, "variants">, text: string | undefined): { selection: Selection; missing: { name: string; options: string[] }[] } {
  const variants = product.variants ?? [];
  const raw = (text ?? "").toLowerCase();
  const tokens = raw
    .split(/[,/;|+&]+|\band\b/)
    .map((t) => t.replace(/:/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const selection: Selection = [];
  const missing: { name: string; options: string[] }[] = [];
  for (const v of variants) {
    const name = v.name.toLowerCase();
    let found = v.options.find((o) => tokens.some((t) => t === o.toLowerCase() || t === `${name} ${o.toLowerCase()}`));
    if (!found) {
      const hits = v.options.filter((o) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(o.toLowerCase())}($|[^\\p{L}\\p{N}])`, "u").test(raw));
      if (hits.length === 1) found = hits[0];
    }
    if (found) selection.push({ name: v.name, option: found });
    else missing.push({ name: v.name, options: v.options });
  }
  return { selection, missing };
}

/** Stable key of an order's details: a "yes" only confirms the exact summary it answered. */
export function quoteKey(q: Pick<OrderQuote, "items" | "phone" | "address" | "city" | "paymentMethod" | "customerName">): string {
  const items = q.items
    .map((i) => `${i.productId}|${i.options.map((o) => `${o.name}=${o.option}`.toLowerCase()).sort().join("&")}|${i.quantity}`)
    .sort()
    .join(";");
  const text = [items, q.phone, q.address.trim().toLowerCase(), q.city.trim().toLowerCase(), q.paymentMethod, q.customerName.trim().toLowerCase()].join("#");
  return createHash("sha256").update(text).digest("hex").slice(0, 24);
}

const STATUS_TEXT: Record<OrderStatus, string> = {
  pending: "Order received — waiting for the shop to confirm it",
  confirmed: "Confirmed — the shop is preparing it",
  processing: "Being packed",
  shipped: "Shipped — on the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  return_initiated: "Return in progress",
  returned: "Returned to the shop",
};

export function orderForAgent(o: Pick<OrderDTO, "orderNumber" | "status" | "total" | "items" | "paymentMethod" | "paymentStatus" | "courier" | "trackingNumber" | "createdAt" | "deliveredAt" | "shippedAt">) {
  const tracking = o.trackingNumber ? `${o.courier ? `${o.courier.toUpperCase()} ` : ""}tracking number ${o.trackingNumber}` : null;
  return {
    orderNumber: o.orderNumber,
    status: o.status,
    statusLabel: ORDER_STATUS_LABELS[o.status],
    statusText: STATUS_TEXT[o.status] + (o.status === "delivered" && o.deliveredAt ? ` on ${formatDate(o.deliveredAt)}` : ""),
    placedOn: formatDate(o.createdAt),
    items: o.items.map((i) => `${i.quantity}× ${itemLabel(i)}`).join(", "),
    total: o.total,
    totalText: formatRs(o.total),
    payment: `${PAYMENT_METHOD_LABELS[o.paymentMethod] ?? o.paymentMethod} (${o.paymentStatus})`,
    courier: o.courier,
    trackingNumber: o.trackingNumber,
    trackingText: tracking,
  };
}

function ordersFromLean(rows: IOrder[]) {
  return rows.map((o) =>
    orderForAgent({
      orderNumber: o.orderNumber,
      status: o.status,
      total: o.total,
      items: o.items.map((i) => ({ ...i, id: "", productId: i.productId.toString(), sku: i.sku ?? null, imageUrl: null, variantSelection: i.variantSelection ?? [] })),
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      courier: o.courier ?? null,
      trackingNumber: o.trackingNumber ?? null,
      createdAt: new Date(o.createdAt).toISOString(),
      deliveredAt: o.deliveredAt ? new Date(o.deliveredAt).toISOString() : null,
      shippedAt: o.shippedAt ? new Date(o.shippedAt).toISOString() : null,
    })
  );
}

/** Creates the order for real, or (playground) validates it in a transaction that is rolled back. */
async function placeOrder(ctx: AgentToolContext, input: Parameters<typeof createOrder>[1], notes: string): Promise<OrderDTO> {
  const actor = { type: "agent" as const, id: null, name: ctx.agentName };
  if (!ctx.test) return createOrder(ctx.sellerId, { ...input, note: notes }, actor, { conversationId: ctx.conversationId });
  await connectDB();
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    return await createOrder(ctx.sellerId, input, actor, { session });
  } finally {
    if (session.inTransaction()) await session.abortTransaction().catch(() => undefined);
    await session.endSession();
  }
}

// ---------------------------------------------------------------------------
// Tool set
// ---------------------------------------------------------------------------

function errorCode(output: unknown): string | undefined {
  if (output && typeof output === "object") {
    const o = output as { ok?: boolean; code?: string; status?: string };
    if (o.code) return o.code;
    if (o.status) return o.status;
  }
  return undefined;
}

/** Wraps a tool's execute to log the call and keep its output for the price guard. */
function logged<I, O>(ctx: AgentToolContext, name: string, fn: (input: I) => Promise<O>) {
  return async (input: I): Promise<O> => {
    const started = Date.now();
    try {
      const out = await fn(input);
      ctx.turn.outputs.push(out);
      const ok = !(out && typeof out === "object" && (out as { ok?: boolean }).ok === false);
      ctx.turn.toolCalls.push({ name, input, ok, code: errorCode(out), ms: Date.now() - started });
      return out;
    } catch (error) {
      ctx.turn.toolCalls.push({ name, input, ok: false, code: "TOOL_ERROR", ms: Date.now() - started });
      throw error;
    }
  };
}

export function buildAgentTools(ctx: AgentToolContext) {
  const { sellerId } = ctx;
  const handlePhone = ctx.channelType === "whatsapp" ? normalizePhone(ctx.customerHandle) : null;

  return {
    searchProducts: tool({
      description:
        "Search the shop's products by name, tag or category. Returns up to 5 products with price (PKR), sale price, stock and variant options with their prices. Use an empty query to list some products.",
      inputSchema: z.object({ query: z.string().max(200).describe("What the customer is looking for, e.g. 'lawn suit' or 'black shoes'") }),
      execute: logged(ctx, "searchProducts", async ({ query }: { query: string }) => {
        const result = await searchProductsFor(sellerId, query);
        return { query, ...result };
      }),
    }),

    getProduct: tool({
      description: "Full details of one product (price, sale price, stock, variant options and prices, description).",
      inputSchema: z.object({ productId: z.string().describe("Product id from searchProducts") }),
      execute: logged(ctx, "getProduct", async ({ productId }: { productId: string }) => {
        await connectDB();
        const p = await loadProduct(sellerId, productId);
        if (!p) return { ok: false, code: "PRODUCT_NOT_FOUND", message: "No such product. Search again with searchProducts." };
        return { ok: true, product: productForAgent(p, await categoryNames(sellerId, [p.categoryId]), true) };
      }),
    }),

    suggestAlternatives: tool({
      description: "In-stock products similar to the given one (same category). Use when a product is out of stock or doesn't fit.",
      inputSchema: z.object({ productId: z.string() }),
      execute: logged(ctx, "suggestAlternatives", async ({ productId }: { productId: string }) => {
        const alternatives = await alternativesFor(sellerId, productId);
        return { ok: true, alternatives };
      }),
    }),

    createOrder: tool({
      description:
        "Place an order (cash on delivery by default). Needs the customer's name, phone, full address, city and the items (productId, quantity, and the option like size/colour when the product has options)." +
        (ctx.confirmBeforeOrder
          ? " The first call returns status 'needs_confirmation' with a summary: show it and ask the customer to confirm. Call again with the same details and confirmed=true only after the customer says yes."
          : ""),
      inputSchema: z.object({
        customerName: z.string().trim().min(2).max(120),
        phone: z.string().trim().max(30).optional().describe("Customer's mobile number. On WhatsApp leave empty to use the number they are chatting from."),
        address: z.string().trim().min(3).max(200).describe("House, street and area"),
        city: z.string().trim().min(2).max(100),
        items: z
          .array(
            z.object({
              productId: z.string(),
              variant: z.string().max(120).optional().describe("Chosen option(s), e.g. 'M' or 'Size M, Red'"),
              quantity: z.number().int().min(1).max(50).default(1),
            })
          )
          .min(1)
          .max(10),
        paymentMethod: z.enum(AGENT_METHOD_CHOICES).default("cod"),
        notes: z.string().trim().max(500).optional(),
        confirmed: z.boolean().optional().describe("true only after the customer agreed to the summary"),
      }),
      execute: logged(ctx, "createOrder", async (input: {
        customerName: string;
        phone?: string;
        address: string;
        city: string;
        items: { productId: string; variant?: string; quantity: number }[];
        paymentMethod: (typeof AGENT_PAYMENT_METHODS)[number];
        notes?: string;
        confirmed?: boolean;
      }) => {
        if (ctx.turn.createdOrder) return ctx.turn.createdOrder;
        await connectDB();

        const phone = normalizePhone(input.phone) ?? (input.phone ? null : handlePhone);
        if (!phone) return { ok: false, code: "INVALID_PHONE", message: "Ask the customer for a valid mobile number, e.g. 0300 1234567." };

        // Build the quote from real products.
        const lines: OrderQuote["items"] = [];
        for (const item of input.items) {
          const product = await loadProduct(sellerId, item.productId);
          if (!product) return { ok: false, code: "PRODUCT_NOT_FOUND", message: "One of the products doesn't exist. Search again with searchProducts and use its id." };
          const { selection, missing } = resolveVariant(product, item.variant);
          if (missing.length) {
            return {
              ok: false,
              code: "CHOOSE_OPTION",
              message: `Ask which ${missing.map((m) => `${m.name.toLowerCase()} (${m.options.join(", ")})`).join(" and ")} the customer wants for ${product.name}.`,
            };
          }
          if (product.status === "out_of_stock" || product.stockQuantity < item.quantity) {
            return {
              ok: false,
              code: "OUT_OF_STOCK",
              message: product.stockQuantity <= 0 ? `${product.name} is out of stock.` : `Only ${product.stockQuantity} left of ${product.name}.`,
              available: Math.max(0, product.stockQuantity),
              alternatives: await alternativesFor(sellerId, product._id.toString()),
            };
          }
          const unitPrice = Math.max(0, unitPriceFor(product, selection));
          lines.push({ productId: product._id.toString(), name: product.name, options: selection, quantity: item.quantity, unitPrice, lineTotal: unitPrice * item.quantity });
        }
        const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
        const quote: OrderQuote = {
          items: lines,
          subtotal,
          total: subtotal,
          customerName: input.customerName,
          phone,
          address: input.address,
          city: input.city,
          paymentMethod: input.paymentMethod,
          ...(input.notes ? { notes: input.notes } : {}),
        };
        const summary = {
          items: lines.map((l) => ({ name: itemLabel({ name: l.name, variantSelection: l.options }), quantity: l.quantity, unitPrice: l.unitPrice, lineTotal: l.lineTotal })),
          total: quote.total,
          totalText: formatRs(quote.total),
          deliverTo: `${quote.customerName}, ${quote.address}, ${quote.city}`,
          phone,
          payment: PAYMENT_METHOD_LABELS[input.paymentMethod],
        };

        const seller = await User.findById(sellerId, { settings: 1 }).lean();
        const codLimit = seller?.settings?.codLimit ?? DEFAULT_COD_LIMIT;
        if (input.paymentMethod === "cod" && quote.total > codLimit) {
          return {
            ok: false,
            code: "COD_LIMIT",
            codLimit,
            total: quote.total,
            message: `Cash on delivery is only for orders up to ${formatRs(codLimit)}. Offer advance payment by bank transfer or JazzCash, or a smaller order.`,
          };
        }

        if (!ctx.shopOpen) {
          ctx.state.closedOrderRequest = quote;
          ctx.turn.handoffReason = "order_while_closed";
          return {
            ok: false,
            code: "SHOP_CLOSED",
            summary,
            message: `The shop is closed${ctx.nextOpenLabel ? ` and opens ${ctx.nextOpenLabel}` : ""}. Tell the customer their details are saved and the team will confirm the order when the shop opens.`,
          };
        }
        if (!ctx.canCreateOrders) {
          ctx.turn.handoffReason = "order_ready_for_seller";
          return { ok: false, code: "SELLER_WILL_BOOK", summary, message: "Tell the customer the team will confirm this order shortly." };
        }

        const key = quoteKey(quote);
        if (ctx.confirmBeforeOrder) {
          const pending = ctx.state.pendingOrder;
          const confirmedEarlier = input.confirmed === true && pending?.key === key && pending.turnId !== ctx.turnId;
          if (!confirmedEarlier) {
            ctx.state.pendingOrder = { key, quote, turnId: ctx.turnId, at: new Date().toISOString() };
            return {
              ok: false,
              status: "needs_confirmation",
              summary,
              message: "Not placed yet. Send this summary (items, total, address, payment) and ask the customer to reply YES to confirm. After they agree, call createOrder again with exactly the same details and confirmed=true.",
            };
          }
        }

        const pin = ctx.snapshot.addressHint;
        const notes = [
          `Booked by ${ctx.agentName} (AI) on ${CHANNEL_LABELS[ctx.channelType]}.`,
          pin ? `Customer shared a location pin: https://maps.google.com/?q=${pin.lat},${pin.lng}` : null,
        ]
          .filter(Boolean)
          .join(" ");

        try {
          const order = await placeOrder(
            ctx,
            {
              customer: { name: quote.customerName, phone },
              items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, variantSelection: l.options })),
              shippingAddress: { line1: quote.address, city: quote.city },
              paymentMethod: input.paymentMethod,
              channel: ctx.channelType,
              customerNote: input.notes,
            },
            notes
          );
          ctx.state.pendingOrder = null;
          const result = {
            ok: true,
            ...(ctx.test ? { test: true, note: "Playground test: the order was checked but NOT saved. Say so." } : {}),
            orderNumber: ctx.test ? `TEST-${order.orderNumber.replace(/\D/g, "")}` : order.orderNumber,
            status: order.status,
            items: summary.items,
            total: order.total,
            totalText: formatRs(order.total),
            message: "Order placed. Give the customer the order number and say the shop will confirm it soon.",
          };
          if (!ctx.test) {
            ctx.turn.orderIds.push(order.id);
            ctx.turn.customerId = order.customer.id;
          }
          ctx.turn.createdOrder = result;
          return result;
        } catch (error) {
          if (isOutOfStockError(error)) {
            const first = error.items[0];
            return {
              ok: false,
              code: "OUT_OF_STOCK",
              message: error.message,
              available: first?.available ?? 0,
              alternatives: first ? await alternativesFor(sellerId, first.productId) : [],
            };
          }
          if (isHttpError(error)) {
            if (error.code === "CUSTOMER_BLOCKED") {
              ctx.turn.handoffReason = "customer_blocked";
              return { ok: false, code: "CUSTOMER_BLOCKED", message: "This order can't be placed on chat. Politely say the team will get in touch. Don't mention blocking." };
            }
            if (error.code === "COD_LIMIT") {
              return { ok: false, code: "COD_LIMIT", codLimit, message: `Cash on delivery is only for orders up to ${formatRs(codLimit)}. Offer advance payment by bank transfer or JazzCash.` };
            }
            if (error.code === "PRODUCT_UNAVAILABLE" || error.code === "VALIDATION_ERROR" || error.status === 400) {
              const fields = Object.values(error.errors ?? {}).flat().filter(Boolean).slice(0, 3);
              return { ok: false, code: error.code ?? "INVALID", message: `${error.message}${fields.length ? ` (${fields.join("; ")})` : ""}. Ask the customer to correct it.` };
            }
          }
          ctx.turn.handoffReason = "order_failed";
          return { ok: false, code: "ORDER_FAILED", message: "The order couldn't be placed. Tell the customer the team will confirm it shortly." };
        }
      }),
    }),

    getOrderStatus: tool({
      description: "Status and tracking of the customer's orders. Pass the order number (e.g. KRB-1042) if they gave one; otherwise their latest orders are found by phone number.",
      inputSchema: z.object({
        orderNumber: z.string().max(30).optional(),
        phone: z.string().max(30).optional().describe("Only if the customer gave a different number than the one they chat from"),
      }),
      execute: logged(ctx, "getOrderStatus", async ({ orderNumber, phone }: { orderNumber?: string; phone?: string }) => {
        await connectDB();
        if (orderNumber && /\d/.test(orderNumber)) {
          const order = await getOrderByNumber(sellerId, orderNumber);
          if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: `No order ${orderNumber} found. Ask the customer to check the number (it looks like KRB-1001).` };
          // Someone else's order (different WhatsApp number): status only, no items or amounts.
          if (handlePhone && order.customer.phone && order.customer.phone !== handlePhone) {
            const full = orderForAgent(order);
            return { ok: true, orders: [{ orderNumber: full.orderNumber, status: full.status, statusLabel: full.statusLabel, statusText: full.statusText, items: "", total: 0, trackingText: full.trackingText }], note: "This order was placed from another number: share the status only." };
          }
          return { ok: true, orders: [orderForAgent(order)] };
        }
        const lookupPhone = normalizePhone(phone) ?? handlePhone;
        const filters: Record<string, unknown>[] = [];
        if (lookupPhone) {
          const customer = await findCustomerByPhone(sellerId, lookupPhone);
          if (customer) {
            filters.push({ customerId: customer._id });
            if (!ctx.test && !ctx.snapshot.customerId) ctx.turn.customerId = customer._id.toString();
          }
        }
        if (ctx.snapshot.customerId) filters.push({ customerId: new Types.ObjectId(ctx.snapshot.customerId) });
        if (ctx.snapshot.orderIds.length) filters.push({ _id: { $in: ctx.snapshot.orderIds.map((id) => new Types.ObjectId(id)) } });
        if (!filters.length) return { ok: false, code: "NO_ORDERS", message: "No orders found for this customer. Ask for the order number (like KRB-1001) or the phone number used for the order." };
        const rows = await Order.find({ sellerId, $or: filters }).sort({ createdAt: -1 }).limit(3).lean<IOrder[]>();
        if (!rows.length) return { ok: false, code: "NO_ORDERS", message: "No orders found for this customer. Ask for the order number (like KRB-1001) or the phone number used for the order." };
        return { ok: true, orders: ordersFromLean(rows) };
      }),
    }),

    handoffToHuman: tool({
      description: "Hand the chat to the shop team (complaints, returns, payment problems, custom requests, or anything you can't answer from tools or the FAQ).",
      inputSchema: z.object({ reason: z.string().max(200) }),
      execute: logged(ctx, "handoffToHuman", async ({ reason }: { reason: string }) => {
        ctx.turn.handoffReason = ctx.turn.handoffReason ?? "agent_requested";
        return { ok: true, reason, message: "The team has been told. Tell the customer someone will reply soon." };
      }),
    }),
  };
}

export type AgentTools = ReturnType<typeof buildAgentTools>;
