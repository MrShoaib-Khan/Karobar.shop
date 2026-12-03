
"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  Eye,
  Package,
  Search,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";

const products = [
  {
    id: 1,
    name: "Wireless Headphones",
    category: "Electronics",
    sku: "WH-2026-001",
    image:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=120&h=120&fit=crop",
    sold: 248,
    revenue: 124000,
    price: 500,
    stock: 32,
    growth: 18.5,
  },
  {
    id: 2,
    name: "Smart Watch Pro",
    category: "Electronics",
    sku: "SW-2026-002",
    image:
      "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=120&h=120&fit=crop",
    sold: 186,
    revenue: 93000,
    price: 500,
    stock: 8,
    growth: 12.4,
  },
  {
    id: 3,
    name: "Premium Sneakers",
    category: "Fashion",
    sku: "PS-2026-003",
    image:
      "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=120&h=120&fit=crop",
    sold: 164,
    revenue: 82000,
    price: 500,
    stock: 45,
    growth: 9.2,
  },
  {
    id: 4,
    name: "Leather Handbag",
    category: "Fashion",
    sku: "LH-2026-004",
    image:
      "https://images.unsplash.com/photo-1584917865442-de89df76afd3?w=120&h=120&fit=crop",
    sold: 132,
    revenue: 66000,
    price: 500,
    stock: 0,
    growth: -3.5,
  },
  {
    id: 5,
    name: "Bluetooth Speaker",
    category: "Electronics",
    sku: "BS-2026-005",
    image:
      "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=120&h=120&fit=crop",
    sold: 98,
    revenue: 49000,
    price: 500,
    stock: 19,
    growth: 6.8,
  },
];

const categories = ["All", "Electronics", "Fashion"];

export default function TopProducts() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [sortBy, setSortBy] = useState("sold");

  const filteredProducts = useMemo(() => {
    return products
      .filter((product) => {
        const matchesSearch =
          product.name.toLowerCase().includes(search.toLowerCase()) ||
          product.sku.toLowerCase().includes(search.toLowerCase());

        const matchesCategory =
          category === "All" || product.category === category;

        return matchesSearch && matchesCategory;
      })
      .sort((a, b) => b[sortBy as "sold" | "revenue"] - a[sortBy as "sold" | "revenue"]);
  }, [search, category, sortBy]);

  const totalSold = products.reduce((sum, p) => sum + p.sold, 0);
  const totalRevenue = products.reduce((sum, p) => sum + p.revenue, 0);

  const formatPrice = (value: number) =>
    `Rs. ${value.toLocaleString("en-PK")}`;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp size={20} />
            </div>

            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Top Selling Products
              </h2>
              <p className="text-xs text-slate-500">
                Discover your best-performing products
              </p>
            </div>
          </div>
        </div>

        <button className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
          <Eye size={15} />
          View All Products
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 divide-x divide-slate-100 border-b border-slate-100 sm:grid-cols-3">
        <div className="p-4">
          <p className="text-xs text-slate-500">Units Sold</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {totalSold.toLocaleString("en-PK")}
          </p>
          <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
            <ArrowUpRight size={13} />
            Top 5 products
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs text-slate-500">Total Revenue</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {formatPrice(totalRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            From listed products
          </p>
        </div>

        <div className="col-span-2 border-t border-slate-100 p-4 sm:col-span-1 sm:border-l sm:border-t-0">
          <p className="text-xs text-slate-500">Products Listed</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {products.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            Best sellers
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products or SKU..."
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {categories.map((item) => (
            <button
              key={item}
              onClick={() => setCategory(item)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                category === item
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
              }`}
            >
              {item}
            </button>
          ))}

          <div className="relative">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-9 appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-xs font-semibold text-slate-600 outline-none focus:border-emerald-500"
            >
              <option value="sold">Most Sold</option>
              <option value="revenue">Highest Revenue</option>
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
          </div>
        </div>
      </div>

      {/* Product list */}
      <div className="divide-y divide-slate-100">
        {filteredProducts.map((product, index) => {
          const maxSold = Math.max(...products.map((p) => p.sold));
          const percentage = (product.sold / maxSold) * 100;

          return (
            <div
              key={product.id}
              className="group flex flex-col gap-4 p-4 transition hover:bg-emerald-50/30 sm:flex-row sm:items-center"
            >
              {/* Product */}
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-500">
                  #{index + 1}
                </div>

                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
                  <img
                    src={product.image}
                    alt={product.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-110"
                  />
                </div>

                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-slate-800">
                    {product.name}
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {product.sku}
                  </p>
                  <span className="mt-1 inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                    {product.category}
                  </span>
                </div>
              </div>

              {/* Units sold */}
              <div className="w-full sm:w-36">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    Units Sold
                  </span>
                  <span className="text-xs font-bold text-slate-800">
                    {product.sold}
                  </span>
                </div>

                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>

              {/* Revenue */}
              <div className="min-w-[105px]">
                <p className="text-[11px] text-slate-400">Revenue</p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {formatPrice(product.revenue)}
                </p>
                <p
                  className={`mt-1 flex items-center gap-1 text-[11px] font-semibold ${
                    product.growth >= 0
                      ? "text-emerald-600"
                      : "text-red-500"
                  }`}
                >
                  {product.growth >= 0 ? (
                    <ArrowUpRight size={12} />
                  ) : (
                    <ArrowDownRight size={12} />
                  )}
                  {Math.abs(product.growth)}%
                </p>
              </div>

              {/* Stock */}
              <div className="min-w-[95px]">
                <p className="text-[11px] text-slate-400">Stock</p>
                <p
                  className={`mt-1 text-sm font-bold ${
                    product.stock === 0
                      ? "text-red-600"
                      : product.stock < 10
                        ? "text-amber-600"
                        : "text-emerald-600"
                  }`}
                >
                  {product.stock === 0
                    ? "Out of stock"
                    : product.stock < 10
                      ? `${product.stock} left`
                      : `${product.stock} units`}
                </p>
              </div>

              <button
                title={`View ${product.name}`}
                className="self-end rounded-lg border border-slate-200 p-2 text-slate-400 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-600 sm:self-center"
              >
                <Eye size={16} />
              </button>
            </div>
          );
        })}

        {filteredProducts.length === 0 && (
          <div className="px-5 py-12 text-center">
            <Package className="mx-auto mb-2 text-slate-300" size={30} />
            <p className="text-sm font-semibold text-slate-600">
              No products found
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Try another search or category.
            </p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-col justify-between gap-2 border-t border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
        <p className="text-xs text-slate-400">
          Showing {filteredProducts.length} of {products.length} demo products
        </p>

        <button className="flex items-center gap-1 text-xs font-bold text-emerald-600 hover:text-emerald-700">
          Explore Product Analytics
          <ArrowUpRight size={14} />
        </button>
      </div>
    </section>
  );
}
