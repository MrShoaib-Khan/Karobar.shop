
"use client";

import {
  ArrowUpRight,
  Download,
  Eye,
  MoreHorizontal,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import { useState } from "react";

const orders = [
  {
    id: "#ORD-2026-001",
    customer: "Ali Ahmed",
    email: "ali.ahmed@gmail.com",
    initials: "AA",
    avatar: "bg-blue-100 text-blue-700",
    product: "Wireless Headphones",
    category: "Electronics",
    quantity: 2,
    amount: 12500,
    date: "07 Nov 2026",
    payment: "Paid",
    status: "Delivered",
  },
  {
    id: "#ORD-2026-002",
    customer: "Fatima Khan",
    email: "fatima.khan@gmail.com",
    initials: "FK",
    avatar: "bg-pink-100 text-pink-700",
    product: "Smart Watch Pro",
    category: "Accessories",
    quantity: 1,
    amount: 18500,
    date: "07 Nov 2026",
    payment: "Pending",
    status: "Processing",
  },
  {
    id: "#ORD-2026-003",
    customer: "Usman Malik",
    email: "usman.malik@gmail.com",
    initials: "UM",
    avatar: "bg-purple-100 text-purple-700",
    product: "Premium Sneakers",
    category: "Fashion",
    quantity: 1,
    amount: 8900,
    date: "06 Nov 2026",
    payment: "Paid",
    status: "Shipped",
  },
  {
    id: "#ORD-2026-004",
    customer: "Ayesha Noor",
    email: "ayesha.noor@gmail.com",
    initials: "AN",
    avatar: "bg-orange-100 text-orange-700",
    product: "Leather Handbag",
    category: "Fashion",
    quantity: 1,
    amount: 14500,
    date: "06 Nov 2026",
    payment: "Paid",
    status: "Processing",
  },
  {
    id: "#ORD-2026-005",
    customer: "Hamza Raza",
    email: "hamza.raza@gmail.com",
    initials: "HR",
    avatar: "bg-emerald-100 text-emerald-700",
    product: "Bluetooth Speaker",
    category: "Electronics",
    quantity: 3,
    amount: 7200,
    date: "05 Nov 2026",
    payment: "Failed",
    status: "Cancelled",
  },
];

const statusStyles: Record<string, string> = {
  Delivered: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  Shipped: "bg-blue-50 text-blue-700 ring-blue-600/20",
  Processing: "bg-amber-50 text-amber-700 ring-amber-600/20",
  Cancelled: "bg-red-50 text-red-700 ring-red-600/20",
};

const paymentStyles: Record<string, string> = {
  Paid: "text-emerald-700",
  Pending: "text-amber-700",
  Failed: "text-red-600",
};

export default function RecentOrders() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");

  const filteredOrders = orders.filter((order) => {
    const matchesSearch =
      order.id.toLowerCase().includes(search.toLowerCase()) ||
      order.customer.toLowerCase().includes(search.toLowerCase()) ||
      order.product.toLowerCase().includes(search.toLowerCase());

    const matchesFilter = filter === "All" || order.status === filter;

    return matchesSearch && matchesFilter;
  });

  const formatPrice = (amount: number) =>
    `Rs. ${amount.toLocaleString("en-PK")}`;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ShoppingBag size={19} />
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Recent Orders
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Manage and track your latest customer orders
          </p>
        </div>

        <button className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
          <Download size={15} />
          Export Orders
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 divide-x divide-slate-100 border-b border-slate-100 sm:grid-cols-4">
        {[
          { label: "Total Orders", value: "1,284", color: "text-slate-900" },
          { label: "Processing", value: "24", color: "text-amber-600" },
          { label: "Shipped", value: "18", color: "text-blue-600" },
          { label: "Delivered", value: "1,102", color: "text-emerald-600" },
        ].map((item) => (
          <div key={item.label} className="px-4 py-4">
            <p className="text-xs text-slate-500">{item.label}</p>
            <p className={`mt-1 text-xl font-bold ${item.color}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Search and filters */}
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order, customer or product..."
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SlidersHorizontal size={15} className="text-slate-400" />
          {["All", "Processing", "Shipped", "Delivered", "Cancelled"].map(
            (item) => (
              <button
                key={item}
                onClick={() => setFilter(item)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  filter === item
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                }`}
              >
                {item}
              </button>
            )
          )}
        </div>
      </div>

      {/* Orders table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[850px] text-left">
          <thead>
            <tr className="bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="px-5 py-4 font-semibold">Order Details</th>
              <th className="px-5 py-4 font-semibold">Customer</th>
              <th className="px-5 py-4 font-semibold">Date</th>
              <th className="px-5 py-4 font-semibold">Payment</th>
              <th className="px-5 py-4 font-semibold">Status</th>
              <th className="px-5 py-4 font-semibold">Total</th>
              <th className="px-5 py-4 text-right font-semibold">Action</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {filteredOrders.map((order) => (
              <tr
                key={order.id}
                className="transition hover:bg-emerald-50/30"
              >
                <td className="px-5 py-4">
                  <p className="text-xs font-bold text-emerald-700">
                    {order.id}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {order.product}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {order.category} · Qty {order.quantity}
                  </p>
                </td>

                <td className="px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${order.avatar}`}
                    >
                      {order.initials}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        {order.customer}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {order.email}
                      </p>
                    </div>
                  </div>
                </td>

                <td className="px-5 py-4 text-xs text-slate-500">
                  {order.date}
                </td>

                <td className="px-5 py-4">
                  <span
                    className={`text-xs font-semibold ${paymentStyles[order.payment]}`}
                  >
                    {order.payment}
                  </span>
                </td>

                <td className="px-5 py-4">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${statusStyles[order.status]}`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    {order.status}
                  </span>
                </td>

                <td className="px-5 py-4 text-sm font-bold text-slate-900">
                  {formatPrice(order.amount)}
                </td>

                <td className="px-5 py-4">
                  <div className="flex justify-end gap-1">
                    <button
                      title="View order"
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600"
                    >
                      <Eye size={16} />
                    </button>
                    <button
                      title="More options"
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <MoreHorizontal size={17} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}

            {filteredOrders.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center">
                  <ShoppingBag className="mx-auto mb-2 text-slate-300" size={28} />
                  <p className="text-sm font-semibold text-slate-600">
                    No orders found
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Try changing your search or status filter.
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <div className="flex flex-col justify-between gap-3 border-t border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
        <p className="text-xs text-slate-500">
          Showing <span className="font-semibold text-slate-800">{filteredOrders.length}</span> of{" "}
          <span className="font-semibold text-slate-800">{orders.length}</span> demo orders
        </p>

        <button className="flex items-center justify-center gap-1 text-xs font-bold text-emerald-600 transition hover:text-emerald-700">
          View All Orders
          <ArrowUpRight size={14} />
        </button>
      </div>
    </section>
  );
}
