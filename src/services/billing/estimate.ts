/**
 * "What would this seller pay?" — the live preview on the invite form and plan editor.
 * Pure (safe in client components). Uses the same rules as the billing engine:
 * commission on delivered order value after the free orders, AI fee per AI-booked order,
 * the monthly fee, and the shipping markup (kept inside the parcel price, never invoiced).
 */
export interface PlanTermsLike {
  planType: "free" | "custom";
  commissionPercent: number;
  monthlyFee: number;
  aiFeePerOrder: number;
  shippingMarkupPercent: number;
  freeOrdersPerMonth: number;
}

export interface ExampleMonth {
  orders: number;
  aiOrders: number;
  avgOrderValue: number;
  parcels: number;
  avgCourierCost: number;
}

export const EXAMPLE_MONTH: ExampleMonth = { orders: 200, aiOrders: 50, avgOrderValue: 2500, parcels: 200, avgCourierCost: 250 };

export interface Estimate {
  billableOrders: number;
  commission: number;
  monthlyFee: number;
  aiFee: number;
  /** What the invoice would say. */
  invoiceTotal: number;
  /** Per parcel the seller sees (courier cost + markup). */
  sellerParcelPrice: number;
  /** Hidden margin across the month's parcels. */
  shippingMargin: number;
  /** invoice + shipping margin */
  platformRevenue: number;
}

export function pctOf(amount: number, percent: number): number {
  return Math.round((amount * percent) / 100);
}

export function estimateMonth(terms: PlanTermsLike, ex: ExampleMonth = EXAMPLE_MONTH): Estimate {
  const free = terms.planType === "free";
  const t = free ? { commissionPercent: 0, monthlyFee: 0, aiFeePerOrder: 0, shippingMarkupPercent: 0, freeOrdersPerMonth: 0 } : terms;
  const num = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  const billableOrders = Math.max(0, num(ex.orders) - Math.floor(num(t.freeOrdersPerMonth)));
  const commission = pctOf(billableOrders * num(ex.avgOrderValue), num(t.commissionPercent));
  const monthlyFee = Math.round(num(t.monthlyFee));
  const aiFee = Math.round(num(ex.aiOrders)) * Math.round(num(t.aiFeePerOrder));
  const markup = pctOf(num(ex.avgCourierCost), num(t.shippingMarkupPercent));
  const shippingMargin = markup * Math.round(num(ex.parcels));
  const invoiceTotal = commission + monthlyFee + aiFee;
  return {
    billableOrders,
    commission,
    monthlyFee,
    aiFee,
    invoiceTotal,
    sellerParcelPrice: Math.round(num(ex.avgCourierCost)) + markup,
    shippingMargin,
    platformRevenue: invoiceTotal + shippingMargin,
  };
}
