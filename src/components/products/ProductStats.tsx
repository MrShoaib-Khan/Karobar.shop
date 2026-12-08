
import {
  Package,
  CheckCircle,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import type { Product } from "@/types/product";

interface ProductStatsProps {
  products: Product[];
}

export default function ProductStats({
  products,
}: ProductStatsProps) {
  const total = products.length;
  const inStock = products.filter(p => p.stock > 10).length;
  const lowStock = products.filter(
    p => p.stock > 0 && p.stock <= 10
  ).length;
  const outOfStock = products.filter(p => p.stock === 0).length;

  const stats = [
    {
      title: "Total Products",
      value: total,
      icon: Package,
      color: "bg-indigo-50 text-indigo-600",
    },
    {
      title: "In Stock",
      value: inStock,
      icon: CheckCircle,
      color: "bg-green-50 text-green-600",
    },
    {
      title: "Low Stock",
      value: lowStock,
      icon: AlertTriangle,
      color: "bg-amber-50 text-amber-600",
    },
    {
      title: "Out of Stock",
      value: outOfStock,
      icon: XCircle,
      color: "bg-red-50 text-red-600",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat) => {
        const Icon = stat.icon;

        return (
          <div
            key={stat.title}
            className="rounded-2xl border border-gray-200 bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500">
                {stat.title}
              </p>

              <div className={`rounded-xl p-3 ${stat.color}`}>
                <Icon size={20} />
              </div>
            </div>

            <h2 className="mt-4 text-3xl font-bold text-gray-900">
              {stat.value}
            </h2>
          </div>
        );
      })}
    </div>
  );
}
