
import {
  ShoppingBag,
  Clock,
  Truck,
  CheckCircle,
  Wallet,
} from "lucide-react";

import type { Order } from "@/types/order";

interface OrdersStatsProps {
  orders: Order[];
}

export default function OrdersStats({
  orders,
}: OrdersStatsProps) {
  const stats = [
    {
      title: "Total Orders",
      value: orders.length,
      icon: ShoppingBag,
      color: "bg-indigo-50 text-indigo-600",
    },
    {
      title: "Pending Orders",
      value: orders.filter(
        (o) => o.status === "Pending"
      ).length,
      icon: Clock,
      color: "bg-amber-50 text-amber-600",
    },
    {
      title: "In Transit",
      value: orders.filter(
        (o) => o.shippingStatus === "In Transit"
      ).length,
      icon: Truck,
      color: "bg-blue-50 text-blue-600",
    },
    {
      title: "Delivered",
      value: orders.filter(
        (o) => o.status === "Delivered"
      ).length,
      icon: CheckCircle,
      color: "bg-green-50 text-green-600",
    },
    {
      title: "Revenue",
      value: `Rs. ${orders
        .filter((o) => o.paymentStatus === "Paid")
        .reduce((sum, o) => sum + o.total, 0)
        .toLocaleString("en-PK")}`,
      icon: Wallet,
      color: "bg-purple-50 text-purple-600",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
      {stats.map((stat) => {
        const Icon = stat.icon;

        return (
          <div
            key={stat.title}
            className="rounded-2xl border border-gray-200 bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-500">
                {stat.title}
              </p>

              <div className={`rounded-xl p-3 ${stat.color}`}>
                <Icon size={20} />
              </div>
            </div>

            <h2 className="mt-4 text-2xl font-bold text-gray-900">
              {stat.value}
            </h2>
          </div>
        );
      })}
    </div>
  );
}
